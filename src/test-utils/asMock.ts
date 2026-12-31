import { vi } from 'vitest';

export type MockFn = ReturnType<typeof vi.fn>;

export const asMock = <T>(fn: T): MockFn => fn as unknown as MockFn;
