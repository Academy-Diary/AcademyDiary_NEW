import { userEvent } from '@testing-library/user-event';

export function createUser() {
  return userEvent.setup();
}
