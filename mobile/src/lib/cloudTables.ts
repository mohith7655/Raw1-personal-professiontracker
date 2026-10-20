/** This project also hosts another app; journal mirroring must never prune its tables. */
export const cloudTable = (name: string) => `tracker_${name}`;
