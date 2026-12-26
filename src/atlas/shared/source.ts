/** The text of a KDL file of the atlas, named from the atlas's own folder. The one file here that setting_builder does not write. */
const FILES = import.meta.glob<string>('../*/*.kdl', { query: '?raw', import: 'default', eager: true });

export const source = (file: string): string => FILES[`../${file}`] ?? '';
