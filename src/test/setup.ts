import "@testing-library/jest-dom/vitest";
import { webcrypto } from "node:crypto";

Object.defineProperty(globalThis, "crypto", {
  value: webcrypto,
  configurable: true
});

class ResizeObserverMock {
  observe() {}
  unobserve() {}
  disconnect() {}
}

Object.defineProperty(globalThis, "ResizeObserver", {
  value: ResizeObserverMock,
  configurable: true
});

Object.defineProperty(globalThis, "matchMedia", {
  value: () => ({
    matches: false,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent: () => false
  }),
  configurable: true
});

Object.defineProperty(URL, "createObjectURL", {
  value: () => "blob:test",
  configurable: true
});

Object.defineProperty(URL, "revokeObjectURL", {
  value: () => undefined,
  configurable: true
});

beforeEach(() => {
  localStorage.clear();
});
