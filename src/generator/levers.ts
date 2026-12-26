// The generator's levers, from content/generator.kdl.
import levers from '../../content/generator.kdl';

export function lever(name: string) {
  const node = levers.find((n) => n.name === name);
  if (!node) throw new Error(`content/generator.kdl: ${name} is missing`);
  return node;
}
