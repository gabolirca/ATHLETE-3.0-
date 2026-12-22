import '@testing-library/jest-dom/vitest';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { resetMockDb } from '../api/mockApi';

afterEach(() => {
  cleanup();
  resetMockDb();
  localStorage.clear();
  sessionStorage.clear();
});
