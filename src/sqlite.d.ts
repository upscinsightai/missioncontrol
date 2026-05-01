// Type declarations for Node 24's built-in node:sqlite module
declare module 'node:sqlite' {
  interface DatabaseSyncOptions {
    open?: boolean;
    enableForeignKeyConstraints?: boolean;
    enableDoubleQuotedStringLiterals?: boolean;
  }

  interface StatementResultingChanges {
    changes: number;
    lastInsertRowid: bigint | number;
  }

  class StatementSync {
    run(...args: any[]): StatementResultingChanges;
    get(...args: any[]): Record<string, any> | undefined;
    all(...args: any[]): Record<string, any>[];
    iterate(...args: any[]): IterableIterator<Record<string, any>>;
    setReadBigInts(enabled: boolean): void;
    expandedSQL: string;
    sourceSQL: string;
  }

  class DatabaseSync {
    constructor(location: string, options?: DatabaseSyncOptions);
    exec(sql: string): void;
    prepare(sql: string): StatementSync;
    close(): void;
    open(options?: { readOnly?: boolean }): void;
    isOpen: boolean;
    isTransaction: boolean;
  }

  const constants: Record<string, number>;
}
