import { readConfig, saveConfig } from '../lib/config.ts';

const before = await readConfig();
if (!before.adminPasswordHash) {
  console.log('Operator login is already in first-run setup mode.');
} else {
  await saveConfig({ adminPasswordHash: undefined });
  const after = await readConfig();
  if (after.adminPasswordHash) throw new Error('Operator password reset did not complete.');
  console.log('Operator password reset. Other local integration settings were preserved.');
}
