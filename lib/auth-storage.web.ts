function getBrowserStorage(): Storage {
  if (typeof window === 'undefined') {
    throw new Error('Browser storage is unavailable');
  }

  return window.localStorage;
}

export const authStorage = {
  async getItem(key: string): Promise<string | null> {
    return getBrowserStorage().getItem(key);
  },
  async setItem(key: string, value: string): Promise<void> {
    getBrowserStorage().setItem(key, value);
  },
  async removeItem(key: string): Promise<void> {
    getBrowserStorage().removeItem(key);
  },
};
