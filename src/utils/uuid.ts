import uuidModule from 'react-native-uuid';

interface UuidApi {
  v4: () => string;
}

// Metro unwraps the CommonJS default export; Node's ESM interop keeps it nested.
const uuid: UuidApi = (uuidModule as unknown as { default?: UuidApi }).default ?? (uuidModule as unknown as UuidApi);

export function generateUUID(): string {
  return uuid.v4();
}
