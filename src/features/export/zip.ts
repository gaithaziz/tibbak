import { crc32 } from "node:zlib";
import type { Readable, Writable } from "node:stream";

/**
 * A small ZIP writer: entries are stored (not compressed: photos and PDFs are already compressed, CSVs are small) and
 * streamed, using data descriptors so a file never has to fit in memory. No ZIP64, so one archive stays under 4 GB and
 * 65 535 entries; the export builder starts a new part before reaching that.
 */
export class ZipWriter {
  private offset = 0;
  private entries: { name: Buffer; crc: number; size: number; offset: number; time: number; date: number }[] =
    [];

  constructor(private sink: Writable) {}

  /** Bytes written so far (the next entry starts here). */
  get size(): number {
    return this.offset;
  }
  get count(): number {
    return this.entries.length;
  }

  private write(buf: Buffer): Promise<void> {
    this.offset += buf.length;
    return new Promise((resolve, reject) => {
      this.sink.write(buf, (err) => (err ? reject(err) : resolve()));
    });
  }

  private dosTime(d: Date) {
    return {
      time: (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1),
      date: ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate(),
    };
  }

  private header(name: Buffer, time: number, date: number): Buffer {
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(20, 4); // version needed
    h.writeUInt16LE(0x0808, 6); // bit 3: sizes follow the data; bit 11: UTF-8 names
    h.writeUInt16LE(0, 8); // method: stored
    h.writeUInt16LE(time, 10);
    h.writeUInt16LE(date, 12);
    h.writeUInt16LE(name.length, 26);
    return Buffer.concat([h, name]);
  }

  async addBuffer(name: string, data: Buffer, now = new Date()): Promise<void> {
    await this.addStream(
      name,
      (async function* () {
        yield data;
      })(),
      now,
    );
  }

  async addStream(name: string, data: AsyncIterable<Uint8Array> | Readable, now = new Date()): Promise<void> {
    const nameBuf = Buffer.from(name, "utf8");
    const { time, date } = this.dosTime(now);
    const start = this.offset;
    await this.write(this.header(nameBuf, time, date));
    let crc = 0;
    let size = 0;
    for await (const chunk of data as AsyncIterable<Uint8Array>) {
      const buf = Buffer.from(chunk);
      crc = crc32(buf, crc);
      size += buf.length;
      await this.write(buf);
    }
    const d = Buffer.alloc(16);
    d.writeUInt32LE(0x08074b50, 0);
    d.writeUInt32LE(crc >>> 0, 4);
    d.writeUInt32LE(size, 8);
    d.writeUInt32LE(size, 12);
    await this.write(d);
    this.entries.push({ name: nameBuf, crc: crc >>> 0, size, offset: start, time, date });
  }

  /** Writes the directory and ends the sink. */
  async finish(): Promise<void> {
    const cdStart = this.offset;
    for (const e of this.entries) {
      const c = Buffer.alloc(46);
      c.writeUInt32LE(0x02014b50, 0);
      c.writeUInt16LE(20, 4);
      c.writeUInt16LE(20, 6);
      c.writeUInt16LE(0x0808, 8);
      c.writeUInt16LE(0, 10);
      c.writeUInt16LE(e.time, 12);
      c.writeUInt16LE(e.date, 14);
      c.writeUInt32LE(e.crc, 16);
      c.writeUInt32LE(e.size, 20);
      c.writeUInt32LE(e.size, 24);
      c.writeUInt16LE(e.name.length, 28);
      c.writeUInt32LE(e.offset, 42);
      await this.write(Buffer.concat([c, e.name]));
    }
    const cdSize = this.offset - cdStart;
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0);
    end.writeUInt16LE(this.entries.length, 8);
    end.writeUInt16LE(this.entries.length, 10);
    end.writeUInt32LE(cdSize, 12);
    end.writeUInt32LE(cdStart, 16);
    await this.write(end);
    await new Promise<void>((resolve, reject) => {
      this.sink.once("error", reject);
      this.sink.end(() => resolve());
    });
  }
}
