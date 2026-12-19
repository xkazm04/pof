import type { AssetSource } from '@pof-std/engine-render';
import { cast, type Scenario } from './theme.ts';

export const color = (hex: string) => Number.parseInt(hex.slice(1), 16);

type Page = HTMLCanvasElement | HTMLImageElement;
type Brush = CanvasRenderingContext2D;

function paint(w: number, h: number, draw: (g: Brush) => void) {
  const page = document.createElement('canvas');
  page.width = w;
  page.height = h;
  draw(page.getContext('2d')!);
  return page;
}

export class Art implements AssetSource {
  pages = new Map<string, Page>();
  private printed = new Map<string, Page>();
  private portraits = new Map<string, string>();
  url(id: string) { return './art/' + id + '.webp'; }
  async load(id: string) {
    const page = this.pages.get(id);
    if (!page) throw new Error('Missing art ' + id);
    return page;
  }
  async prepare() {
    await Promise.all(['glade', 'grove', 'flag', 'rock', 'bush', 'stump', 'acorn', 'crest', ...cast].map(async id => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.src = this.url(id);
      await img.decode();
      this.pages.set(id, img);
      if (['rock', 'bush', 'stump', 'acorn'].includes(id)) this.prefilter(id, id === 'acorn' ? 76 : 124);
    }));
    for (const [id, pic] of Object.entries(textures())) this.pages.set(id, pic);
  }

  // The adapter uses bilinear minification. Prefilter large pages at roughly
  // board resolution to keep a moving weapon or an eye from sparkling.
  private prefilter(id: string, width: number) {
    const source = this.pages.get(id)!;
    this.printed.set(id, source);
    this.pages.set(id, paint(width, Math.round(width * source.height / source.width), g => {
      g.imageSmoothingQuality = 'high';
      g.drawImage(source, 0, 0, g.canvas.width, g.canvas.height);
    }));
  }

  portrait(key: string) {
    if (!this.portraits.has(key)) this.portraits.set(key, (this.printed.get(key) as HTMLCanvasElement).toDataURL());
    return this.portraits.get(key)!;
  }

  // Color just the blue cloth or the red cloth. Keep metallic highlights, fur
  // and weapons intact. A new look gets separate pages so retries reuse them.
  dress(rules: Scenario) {
    const key = (asset: string, tint: string) => {
      const name = asset + tint;
      if (!this.pages.has(name)) {
        const original = this.pages.get(asset)!;
        const blue = ['mouse', 'fox', 'hare', 'badger', 'crest'].includes(asset);
        const pic = paint(original.width, original.height, g => {
          g.drawImage(original, 0, 0);
          const pixels = g.getImageData(0, 0, original.width, original.height);
          const data = pixels.data;
          const rgb = color(tint);
          const swatch = [rgb >> 16, (rgb >> 8) & 255, rgb & 255];
          for (let i = 0; i < data.length; i += 4) {
            const r = data[i], green = data[i + 1], b = data[i + 2];
            // Separate the warm folds of the flag from its golden trim.
            const amount = blue ? Math.min(b - r, b - green)
              : asset === 'flag' ? Math.min(r - green, r - b, (r - green) * 0.68 + b - green)
              : Math.min(r - green, r - b, b + 31 - green, (r - green) * 0.53 - 10);
            if (amount <= 8 || !data[i + 3]) continue;
            const weight = Math.min(1, (amount - 8) / 18);
            const intensity = (Math.max(r, green, b) - Math.min(r, green, b)) / 230;
            const white = Math.min(r, green, b) * 0.86;
            for (let j = 0; j < 3; j++) {
              const dye = swatch[j] * intensity + white;
              data[i + j] += (dye - data[i + j]) * weight;
            }
          }
          g.putImageData(pixels, 0, 0);
        });
        this.pages.set(name, pic);
        this.prefilter(name, asset === 'flag' ? 120 : 146);
      }
      return name;
    };
    const { allies, enemies } = rules.palette;
    return {
      crest: key('crest', allies),
      flag: key('flag', enemies),
      captured: key('flag', allies),
      cast: [...rules.squad, ...rules.raiders].map((u, i) => key(u.art, i < 4 ? allies : enemies)),
    };
  }
}

export type Costume = ReturnType<Art['dress']>;

function box(g: Brush, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

function tile() {
  return paint(240, 184, g => {
    box(g, 1, 1, 238, 182, 13);
    const glass = g.createLinearGradient(0, 0, 0, 184);
    glass.addColorStop(0, 'rgba(255,255,255,0.82)');
    glass.addColorStop(0.15, 'rgba(255,255,255,0.70)');
    glass.addColorStop(0.92, 'rgba(231,237,224,0.65)');
    glass.addColorStop(1, 'rgba(162,183,148,0.78)');
    g.fillStyle = glass;
    g.fill();
    g.lineWidth = 2.8;
    g.strokeStyle = '#2838169c';
    g.stroke();
    box(g, 4, 4, 232, 175, 10);
    g.strokeStyle = '#fffffed4';
    g.lineWidth = 3;
    g.stroke();
  });
}

function zone(outline = false) {
  return paint(240, 184, g => {
    box(g, 5, 5, 230, 174, 13);
    if (!outline) {
      const wash = g.createLinearGradient(0, 0, 0, 184);
      wash.addColorStop(0, '#ffffffae');
      wash.addColorStop(1, '#e0edffda');
      g.fillStyle = wash;
      g.fill();
    }
    g.strokeStyle = '#fff';
    g.lineWidth = outline ? 9 : 5;
    g.stroke();
  });
}

function health(n: number) {
  return paint(168, 29, g => {
    g.fillStyle = '#191521';
    box(g, 1, 1, 166, 27, 11); g.fill();
    const step = 152 / n;
    for (let i = 0; i < n; i++) {
      box(g, 9 + i * step, 6, step - 2, 15, 3);
      g.fillStyle = '#30272b';
      g.fill();
    }
  });
}

function textures(): Record<string, Page> {
  const images: Record<string, Page> = {
    tile: tile(), zone: zone(), rim: zone(true),
    dot: paint(36, 36, g => {
      g.shadowColor = '#233130bc'; g.shadowBlur = 4; g.shadowOffsetY = 3;
      g.fillStyle = '#fff'; g.beginPath(); g.arc(18, 16, 11, 0, Math.PI * 2); g.fill();
    }),
    shadow: paint(200, 80, g => {
      g.scale(1, 0.4);
      const grad = g.createRadialGradient(100, 100, 2, 100, 100, 98);
      grad.addColorStop(0, '#1a1d09ee'); grad.addColorStop(0.64, '#1822099a'); grad.addColorStop(1, '#15230b00');
      g.fillStyle = grad; g.fillRect(0, 0, 200, 200);
    }),
    glow: paint(144, 144, g => {
      const glint = g.createRadialGradient(72, 72, 0, 72, 72, 72);
      glint.addColorStop(0, '#fff'); glint.addColorStop(0.48, '#ffffff57'); glint.addColorStop(1, '#fff0');
      g.fillStyle = glint; g.fillRect(0, 0, 144, 144);
    }),
    marker: paint(88, 63, g => {
      g.lineJoin = 'round';
      g.beginPath(); g.moveTo(6, 8); g.lineTo(82, 8); g.lineTo(44, 57); g.closePath();
      g.lineWidth = 10; g.strokeStyle = '#40260e'; g.stroke();
      g.fillStyle = '#fff7b2'; g.fill();
      g.beginPath(); g.moveTo(10, 18); g.lineTo(78, 18); g.lineTo(44, 56); g.closePath();
      g.fillStyle = '#ffb800'; g.fill();
    }),
    check: paint(60, 60, g => {
      g.fillStyle = '#162538'; g.beginPath(); g.arc(30, 30, 29, 0, Math.PI * 2); g.fill();
      g.beginPath(); g.moveTo(15, 29); g.lineTo(26, 40); g.lineTo(45, 19);
      g.lineWidth = 8; g.lineCap = 'round'; g.strokeStyle = '#fff'; g.stroke();
    }),
    bar: paint(72, 24, g => {
      g.fillStyle = 'white'; box(g, 0, 0, 72, 24, 5); g.fill();
    }),
    star: paint(72, 72, g => {
      g.fillStyle = '#fff';
      g.beginPath(); g.moveTo(36, 0);
      g.quadraticCurveTo(39, 32, 72, 36); g.quadraticCurveTo(39, 39, 36, 72);
      g.quadraticCurveTo(32, 39, 0, 36); g.quadraticCurveTo(32, 32, 36, 0);
      g.fill();
    }),
    pulse: paint(164, 164, g => {
      g.beginPath(); g.arc(82, 82, 76, 0, Math.PI * 2); g.lineWidth = 9; g.strokeStyle = 'white'; g.stroke();
    }),
    slash: paint(200, 160, g => {
      g.beginPath(); g.moveTo(4, 147); g.quadraticCurveTo(36, 47, 196, 8); g.quadraticCurveTo(85, 53, 4, 147);
      g.fillStyle = 'white'; g.fill();
    }),
  };
  for (let hp = 1; hp <= 10; hp++) images['meter' + hp] = health(hp);
  return images;
}
