/* eslint-env jest */
/**
 * Shared Jest setup (runs before each test file).
 *
 * - AsyncStorage: the library's in-memory mock. Test files can still override
 *   it with their own jest.mock() factory.
 * - fetch: default implementation rejects so no test can reach the network by
 *   accident. Tests that exercise network code install their own jest.fn().
 */

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

global.fetch = jest.fn(() =>
  Promise.reject(new Error('Network access is disabled in tests; mock global.fetch')),
);
