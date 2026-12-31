import fs from 'node:fs';
import path from 'node:path';
import { deflateRawSync } from 'node:zlib';

const ZIP_LOCAL_SIGNATURE = 0x04034b50;
const ZIP_CENTRAL_SIGNATURE = 0x02014b50;
const ZIP_END_SIGNATURE = 0x06054b50;
const ZIP_UNICODE_FLAG = 0x0800;
const ZIP_DOS_DATE = 0x0021; // 1980-01-01，固定时间戳保证同输入生成相同字节
const ZIP_DOS_TIME = 0;
const MAX_UINT32 = 0xffffffff;

const CRC32_TABLE = new Uint32Array(256);
for (let index = 0; index < 256; index += 1) {
  let value = index;
  for (let bit = 0; bit < 8; bit += 1) {
    value = (value & 1) === 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  }
  CRC32_TABLE[index] = value >>> 0;
}

export function crc32(buffer) {
  let crc = 0xffffffff;
  for (const byte of buffer) {
    crc = CRC32_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function writeBuffer(fd, buffer) {
  let offset = 0;
  while (offset < buffer.length) {
    offset += fs.writeSync(fd, buffer, offset);
  }
}

/**
 * 只用 Node 内置 zlib 写 ZIP，不新增依赖也不调用系统 zip 命令。
 * 不写目录项；文件名统一用正斜杠，支持 UTF-8 文件名。
 */
export function writeZip(files, outputPath) {
  if (files.length === 0) throw new Error('dist 为空，拒绝生成 ZIP');
  if (files.length > 0xffff) throw new Error('dist 文件数超过 ZIP 限制');

  fs.mkdirSync(path.dirname(outputPath), { recursive: true });
  const temporary = `${outputPath}.tmp-${process.pid}-${Date.now()}`;
  const fd = fs.openSync(temporary, 'wx');
  try {
    const centralEntries = [];
    let offset = 0;

    for (const file of files) {
      const raw = fs.readFileSync(file.absolutePath);
      if (raw.length !== file.size) {
        throw new Error(`文件大小在打包期间变化: ${file.name}`);
      }
      const compressed = deflateRawSync(raw, { level: 6 });
      const useDeflate = compressed.length < raw.length;
      const data = useDeflate ? compressed : raw;
      const method = useDeflate ? 8 : 0;
      if (data.length > MAX_UINT32 || raw.length > MAX_UINT32) {
        throw new Error(`单文件超过 ZIP 4GB 限制: ${file.name}`);
      }

      const name = Buffer.from(file.name, 'utf8');
      if (name.length > 0xffff) {
        throw new Error(`文件路径超过 ZIP 限制: ${file.name}`);
      }
      const checksum = crc32(raw);
      const local = Buffer.alloc(30 + name.length);
      local.writeUInt32LE(ZIP_LOCAL_SIGNATURE, 0);
      local.writeUInt16LE(20, 4);
      local.writeUInt16LE(ZIP_UNICODE_FLAG, 6);
      local.writeUInt16LE(method, 8);
      local.writeUInt16LE(ZIP_DOS_TIME, 10);
      local.writeUInt16LE(ZIP_DOS_DATE, 12);
      local.writeUInt32LE(checksum, 14);
      local.writeUInt32LE(data.length, 18);
      local.writeUInt32LE(raw.length, 22);
      local.writeUInt16LE(name.length, 26);
      local.writeUInt16LE(0, 28);
      name.copy(local, 30);

      if (offset + local.length + data.length > MAX_UINT32) {
        throw new Error('ZIP 超过 4GB 限制');
      }
      writeBuffer(fd, local);
      writeBuffer(fd, data);

      const central = Buffer.alloc(46 + name.length);
      central.writeUInt32LE(ZIP_CENTRAL_SIGNATURE, 0);
      central.writeUInt16LE(0x0314, 4); // Unix + ZIP 2.0
      central.writeUInt16LE(20, 6);
      central.writeUInt16LE(ZIP_UNICODE_FLAG, 8);
      central.writeUInt16LE(method, 10);
      central.writeUInt16LE(ZIP_DOS_TIME, 12);
      central.writeUInt16LE(ZIP_DOS_DATE, 14);
      central.writeUInt32LE(checksum, 16);
      central.writeUInt32LE(data.length, 20);
      central.writeUInt32LE(raw.length, 24);
      central.writeUInt16LE(name.length, 28);
      central.writeUInt16LE(0, 30);
      central.writeUInt16LE(0, 32);
      central.writeUInt16LE(0, 34);
      central.writeUInt16LE(0, 36);
      const mode =
        (0o100000 | (fs.statSync(file.absolutePath).mode & 0o777)) >>> 0;
      central.writeUInt32LE((mode << 16) >>> 0, 38);
      central.writeUInt32LE(offset, 42);
      name.copy(central, 46);
      centralEntries.push(central);
      offset += local.length + data.length;
    }

    const centralOffset = offset;
    let centralSize = 0;
    for (const entry of centralEntries) {
      writeBuffer(fd, entry);
      centralSize += entry.length;
    }
    if (centralOffset > MAX_UINT32 || centralSize > MAX_UINT32) {
      throw new Error('ZIP 中央目录超过 4GB 限制');
    }

    const end = Buffer.alloc(22);
    end.writeUInt32LE(ZIP_END_SIGNATURE, 0);
    end.writeUInt16LE(0, 4);
    end.writeUInt16LE(0, 6);
    end.writeUInt16LE(centralEntries.length, 8);
    end.writeUInt16LE(centralEntries.length, 10);
    end.writeUInt32LE(centralSize, 12);
    end.writeUInt32LE(centralOffset, 16);
    end.writeUInt16LE(0, 20);
    writeBuffer(fd, end);
  } catch (error) {
    fs.closeSync(fd);
    fs.rmSync(temporary, { force: true });
    throw error;
  }
  fs.closeSync(fd);

  try {
    fs.renameSync(temporary, outputPath);
  } catch (error) {
    if (!['EEXIST', 'EPERM'].includes(error.code)) {
      fs.rmSync(temporary, { force: true });
      throw error;
    }
    fs.rmSync(outputPath, { force: true });
    fs.renameSync(temporary, outputPath);
  }
}
