import { once } from 'node:events';
import { createServer, type AddressInfo, type Socket } from 'node:net';
import { sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { createDatabase, type Database } from '../src/db/client';

/** One message of the PostgreSQL protocol: a letter, the length, the content. */
function message(type: string, content = Buffer.alloc(0)) {
  const head = Buffer.alloc(5);
  head.write(type);
  head.writeInt32BE(content.length + 4, 1);
  return Buffer.concat([head, content]);
}
const READY = message('Z', Buffer.from('I'));

/**
 * Just enough of a PostgreSQL server to connect to and query (every answer is empty), so the test
 * can do what a managed database does: hang up on an idle connection.
 */
function fakePostgres() {
  const connections = new Set<Socket>();
  const server = createServer((socket) => {
    connections.add(socket);
    socket.on('close', () => connections.delete(socket));
    socket.on('error', () => {});
    let greeted = false;
    socket.on('data', (data) => {
      if (!greeted) {
        greeted = true;
        socket.write(Buffer.concat([message('R', Buffer.alloc(4)), READY])); // "no password needed"
      } else if (data[0] === 'Q'.charCodeAt(0)) {
        socket.write(Buffer.concat([message('C', Buffer.from('SELECT 0\0')), READY]));
      }
    });
  });
  return { server, connections };
}

describe('a managed database that goes to sleep (Neon)', () => {
  const postgres = fakePostgres();
  let database: Database;
  beforeAll(async () => {
    postgres.server.listen(0, '127.0.0.1');
    await once(postgres.server, 'listening');
    const { port } = postgres.server.address() as AddressInfo;
    database = await createDatabase({ databaseUrl: `postgresql://app@127.0.0.1:${port}/app` });
  });
  afterAll(async () => {
    await database.close();
    postgres.server.close();
  });

  it('may close our idle connections: the API lives on and opens a new one', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await database.db.execute(sql`select 1`);
    expect(postgres.connections.size).toBe(1);

    // "terminating connection due to administrator command", then it hangs up. Unhandled, this
    // stops the whole process (and fails this test).
    const reason = 'SFATAL\0C57P01\0Mterminating connection due to administrator command\0\0';
    for (const socket of postgres.connections) socket.end(message('E', Buffer.from(reason)));
    await vi.waitFor(() => expect(log).toHaveBeenCalled());
    expect(String(log.mock.calls[0]![0])).toContain('Database connection lost');

    await expect(database.db.execute(sql`select 1`)).resolves.toBeDefined();
    expect(postgres.connections.size).toBe(1);
    log.mockRestore();
  });
});
