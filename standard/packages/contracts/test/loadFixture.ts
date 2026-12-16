import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../fixtures/', import.meta.url));

export function loadFixture(name: string): unknown {
  return JSON.parse(readFileSync(`${dir}${name}`, 'utf8'));
}

export function fixtureNames(): string[] {
  return readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
}

/** A deep copy of a fixture, typed loosely so a test can break one field. */
export function mutableFixture(name: string): Record<string, any> {
  return structuredClone(loadFixture(name)) as Record<string, any>;
}
