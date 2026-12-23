/**
 * The WebGPU error scopes of one operation. WebGPU hands an error to the innermost open scope of its kind and to no
 * other. PlayCanvas's development build (what a bundler picks in development) opens its own around every buffer,
 * texture and pass and only prints what they catch, so an executor that asked its own two scopes would call a refused
 * texture built and a refused submission drawn, and would hear of a refused buffer only through the write that follows
 * it. While an operation is open, the scopes closed inside it are therefore listened to as well.
 */
const message = (e: unknown): string => (e instanceof Error ? e.message : String(e));

type Pop = () => Promise<GPUError | null>;

export interface ErrorScopes {
  /** Closes them, in the same turn as the work they cover. Answers the first error, or undefined; never rejects: a rejected pop is an error with its reason. */
  close(): Promise<string | undefined>;
}

/** Opens an out-of-memory and a validation scope on `dev`. */
export function openErrorScopes(dev: GPUDevice): ErrorScopes {
  const caught: Promise<string | undefined>[] = [];
  const pop: Pop = dev.popErrorScope;
  const listen = (): Promise<GPUError | null> => {
    let p: Promise<GPUError | null>;
    try {
      p = pop.call(dev);
    } catch (e) {
      p = Promise.reject(e);
    }
    caught.push(p.then((e) => (e ? e.message : undefined), (e: unknown) => `popErrorScope rejected: ${message(e)}`));
    return p;
  };
  const own = Object.getOwnPropertyDescriptor(dev, 'popErrorScope');
  dev.pushErrorScope('out-of-memory');
  dev.pushErrorScope('validation');
  Object.defineProperty(dev, 'popErrorScope', { value: listen, configurable: true, writable: true });
  return {
    close() {
      if (own) Object.defineProperty(dev, 'popErrorScope', own);
      else delete (dev as { popErrorScope?: Pop }).popErrorScope;
      void listen();
      void listen();
      return Promise.all(caught).then((all) => all.find((x) => x !== undefined));
    },
  };
}
