/** Module-level constants shared by every message in one generated chunk. */
export class ModuleScope {
  readonly consts: Array<string> = [];
  private readonly seen = new Map<string, string>();
  hoist(code: string): string {
    let name = this.seen.get(code);
    if (!name) {
      name = `v${this.consts.length}`;
      this.consts.push(`const ${name} = ${code};`);
      this.seen.set(code, name);
    }
    return name;
  }
}
