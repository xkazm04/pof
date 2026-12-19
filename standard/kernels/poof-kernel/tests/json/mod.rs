//! A small JSON reader for the test fixtures' `expected.json` (the kernel takes no dependency for its tests). It reads
//! what `JSON.stringify` writes: objects, arrays, numbers, strings without escapes beyond the simple ones, booleans and
//! null. Indexing a missing key or a value of the wrong type panics, which fails the test that asked.

use std::ops::Index;

#[derive(Debug, Clone, PartialEq)]
pub enum Value {
    Null,
    Bool(bool),
    Num(f64),
    Str(String),
    Arr(Vec<Value>),
    Obj(Vec<(String, Value)>),
}

static NULL: Value = Value::Null;

impl Value {
    pub fn num(&self) -> f64 {
        match self {
            Value::Num(n) => *n,
            other => panic!("not a number: {other:?}"),
        }
    }

    pub fn str(&self) -> &str {
        match self {
            Value::Str(s) => s,
            other => panic!("not a string: {other:?}"),
        }
    }

    pub fn bool(&self) -> bool {
        match self {
            Value::Bool(b) => *b,
            other => panic!("not a boolean: {other:?}"),
        }
    }

    pub fn arr(&self) -> &[Value] {
        match self {
            Value::Arr(a) => a,
            other => panic!("not an array: {other:?}"),
        }
    }
}

impl Index<&str> for Value {
    type Output = Value;
    /// A missing key reads as null, so `expected["x"]` of an absent optional key is `Value::Null`.
    fn index(&self, key: &str) -> &Value {
        match self {
            Value::Obj(o) => o.iter().find(|(k, _)| k == key).map_or(&NULL, |(_, v)| v),
            other => panic!("not an object (looking for {key}): {other:?}"),
        }
    }
}

pub fn parse(s: &str) -> Result<Value, String> {
    let mut p = Parser { b: s.as_bytes(), at: 0 };
    let v = p.value()?;
    p.ws();
    if p.at != p.b.len() {
        return Err(format!("trailing input at {}", p.at));
    }
    Ok(v)
}

struct Parser<'a> {
    b: &'a [u8],
    at: usize,
}

impl Parser<'_> {
    fn ws(&mut self) {
        while self.b.get(self.at).is_some_and(|c| c.is_ascii_whitespace()) {
            self.at += 1;
        }
    }

    fn eat(&mut self, lit: &str) -> Result<(), String> {
        if self.b[self.at..].starts_with(lit.as_bytes()) {
            self.at += lit.len();
            Ok(())
        } else {
            Err(format!("expected {lit} at {}", self.at))
        }
    }

    fn value(&mut self) -> Result<Value, String> {
        self.ws();
        match self.b.get(self.at) {
            Some(b'{') => {
                self.at += 1;
                let mut out = Vec::new();
                self.ws();
                if self.b.get(self.at) == Some(&b'}') {
                    self.at += 1;
                    return Ok(Value::Obj(out));
                }
                loop {
                    self.ws();
                    let Value::Str(k) = self.value()? else { return Err(format!("expected a key at {}", self.at)) };
                    self.ws();
                    self.eat(":")?;
                    out.push((k, self.value()?));
                    self.ws();
                    match self.b.get(self.at) {
                        Some(b',') => self.at += 1,
                        Some(b'}') => {
                            self.at += 1;
                            return Ok(Value::Obj(out));
                        }
                        _ => return Err(format!("expected , or }} at {}", self.at)),
                    }
                }
            }
            Some(b'[') => {
                self.at += 1;
                let mut out = Vec::new();
                self.ws();
                if self.b.get(self.at) == Some(&b']') {
                    self.at += 1;
                    return Ok(Value::Arr(out));
                }
                loop {
                    out.push(self.value()?);
                    self.ws();
                    match self.b.get(self.at) {
                        Some(b',') => self.at += 1,
                        Some(b']') => {
                            self.at += 1;
                            return Ok(Value::Arr(out));
                        }
                        _ => return Err(format!("expected , or ] at {}", self.at)),
                    }
                }
            }
            Some(b'"') => {
                self.at += 1;
                let mut s = String::new();
                loop {
                    match self.b.get(self.at) {
                        Some(b'"') => {
                            self.at += 1;
                            return Ok(Value::Str(s));
                        }
                        Some(b'\\') => {
                            let c = self.b.get(self.at + 1).copied().ok_or("unterminated escape")?;
                            s.push(match c {
                                b'n' => '\n',
                                b't' => '\t',
                                other => other as char,
                            });
                            self.at += 2;
                        }
                        Some(c) => {
                            s.push(*c as char);
                            self.at += 1;
                        }
                        None => return Err("unterminated string".to_string()),
                    }
                }
            }
            Some(b't') => self.eat("true").map(|_| Value::Bool(true)),
            Some(b'f') => self.eat("false").map(|_| Value::Bool(false)),
            Some(b'n') => self.eat("null").map(|_| Value::Null),
            Some(_) => {
                let start = self.at;
                while self.b.get(self.at).is_some_and(|c| matches!(c, b'-' | b'+' | b'.' | b'e' | b'E' | b'0'..=b'9')) {
                    self.at += 1;
                }
                let text = std::str::from_utf8(&self.b[start..self.at]).map_err(|e| e.to_string())?;
                text.parse::<f64>().map(Value::Num).map_err(|e| format!("bad number {text} at {start}: {e}"))
            }
            None => Err("unexpected end".to_string()),
        }
    }
}
