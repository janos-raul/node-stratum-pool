var crypto = require("crypto");
var bs58check = require("bs58check");
var base58 = bs58check.default || bs58check; // v4 is an ES module
var bitcoin = require("bitcoinjs-lib");
var bchaddr = require("bchaddrjs");

// Version bits miners may roll (BIP320: bits 13-28)
var BIP320_MASK = 0x1fffe000;

/**
 * The version-rolling mask the pool offers for a coin: the BIP320 bits, or
 * fewer when the coin config's versionMask is narrower. Bits outside BIP320
 * (such as bit 29 in 0x3fffe000) are dropped: they are part of the BIP9
 * version prefix and must not be rolled.
 */
exports.versionRollingMask = function (coin) {
  var configured = coin && coin.versionMask ? parseInt(coin.versionMask, 16) : NaN;
  return isNaN(configured) ? BIP320_MASK : configured & BIP320_MASK;
};

// 8 hex digits without "0x" (Bitmain firmware does not accept the prefix)
exports.versionMaskHex = function (mask) {
  return mask.toString(16).padStart(8, "0");
};

exports.addressFromEx = function (exAddress, ripdm160Key) {
  try {
    var versionByte = exports.getVersionByte(exAddress);
    var addrBase = Buffer.concat([
      versionByte,
      Buffer.from(ripdm160Key, "hex"),
    ]);
    // bs58check.encode appends the 4-byte checksum itself (adding one here
    // as well produced an invalid address)
    return base58.encode(addrBase);
  } catch (e) {
    return null;
  }
};

exports.getVersionByte = function (addr) {
  var versionByte = Buffer.from(base58.decode(addr)).slice(0, 1);
  return versionByte;
};

exports.sha256 = function (buffer) {
  var hash1 = crypto.createHash("sha256");
  hash1.update(buffer);
  return hash1.digest();
};

exports.sha256d = function (buffer) {
  return exports.sha256(exports.sha256(buffer));
};

exports.reverseBuffer = function (buffer) {
  return Buffer.from(buffer).reverse();
};

exports.reverseHex = function (hex) {
  return exports.reverseBuffer(Buffer.from(hex, "hex")).toString("hex");
};

exports.reverseByteOrder = function (buff) {
  for (var i = 0; i < 8; i++)
    buff.writeUInt32LE(buff.readUInt32BE(i * 4), i * 4);
  return exports.reverseBuffer(buff);
};

exports.uint256BufferFromHash = function (hex) {
  var fromHex = Buffer.from(hex, "hex");
  if (fromHex.length != 32) {
    var empty = Buffer.alloc(32);
    empty.fill(0);
    fromHex.copy(empty);
    fromHex = empty;
  }
  return exports.reverseBuffer(fromHex);
};

exports.hexFromReversedBuffer = function (buffer) {
  return exports.reverseBuffer(buffer).toString("hex");
};

exports.varIntBuffer = function (n) {
  if (n < 0xfd) return Buffer.from([n]);
  else if (n <= 0xffff) {
    var buff = Buffer.alloc(3);
    buff[0] = 0xfd;
    buff.writeUInt16LE(n, 1);
    return buff;
  } else if (n <= 0xffffffff) {
    var buff = Buffer.alloc(5);
    buff[0] = 0xfe;
    buff.writeUInt32LE(n, 1);
    return buff;
  } else {
    var buff = Buffer.alloc(9);
    buff[0] = 0xff;
    buff.writeBigUInt64LE(BigInt(n), 1);
    return buff;
  }
};

exports.varStringBuffer = function (string) {
  var strBuff = Buffer.from(string);
  return Buffer.concat([exports.varIntBuffer(strBuff.length), strBuff]);
};

exports.serializeNumber = function (n) {
  if (n >= 1 && n <= 16) return Buffer.from([0x50 + n]);
  var l = 1;
  var buff = Buffer.alloc(9);
  while (n > 0x7f) {
    buff.writeUInt8(n % 256, l++);
    // Not n >>= 8: that is a signed 32-bit shift, which breaks for n >= 2^31
    // (coinbase timestamps from 2038-01-19)
    n = Math.floor(n / 256);
  }
  buff.writeUInt8(l, 0);
  buff.writeUInt8(n, l++);
  return buff.slice(0, l);
};

exports.serializeString = function (s) {
  // Length prefix counts bytes, not characters (UTF-8)
  var bytes = Buffer.from(s, "utf8");
  var n = bytes.length;
  if (n < 253) return Buffer.concat([Buffer.from([n]), bytes]);
  else if (n < 0x10000)
    return Buffer.concat([Buffer.from([253]), exports.packUInt16LE(n), bytes]);
  else if (n < 0x100000000)
    return Buffer.concat([Buffer.from([254]), exports.packUInt32LE(n), bytes]);
  else {
    var lenBuff = Buffer.alloc(8);
    lenBuff.writeBigUInt64LE(BigInt(n), 0);
    return Buffer.concat([Buffer.from([255]), lenBuff, bytes]);
  }
};

exports.packUInt16LE = function (num) {
  var buff = Buffer.alloc(2);
  buff.writeUInt16LE(num, 0);
  return buff;
};

exports.packInt32LE = function (num) {
  var buff = Buffer.alloc(4);
  buff.writeInt32LE(num, 0);
  return buff;
};

exports.packInt32BE = function (num) {
  var buff = Buffer.alloc(4);
  buff.writeInt32BE(num, 0);
  return buff;
};

exports.packUInt32LE = function (num) {
  var buff = Buffer.alloc(4);
  buff.writeUInt32LE(num, 0);
  return buff;
};

exports.packUInt32BE = function (num) {
  if (typeof num === "bigint") {
    num = Number(num);
  }
  if (typeof num !== "number" || num > 0xffffffff || num < 0) {
    throw new TypeError(
      'The value of "num" is out of range. It must be a number between 0 and 4,294,967,295 or a safe bigint.'
    );
  }
  var buff = Buffer.alloc(4);
  buff.writeUInt32BE(num, 0);
  return buff;
};

exports.packInt64LE = function (num) {
  var buff = Buffer.alloc(8);
  buff.writeUInt32LE(num % Math.pow(2, 32), 0);
  buff.writeUInt32LE(Math.floor(num / Math.pow(2, 32)), 4);
  return buff;
};

exports.range = function (start, stop, step) {
  if (typeof stop === "undefined") {
    stop = start;
    start = 0;
  }
  if (typeof step === "undefined") {
    step = 1;
  }
  if ((step > 0 && start >= stop) || (step < 0 && start <= stop)) {
    return [];
  }
  var result = [];
  for (var i = start; step > 0 ? i < stop : i > stop; i += step) {
    result.push(i);
  }
  return result;
};

exports.pubkeyToScript = function (key) {
  if (key.length !== 66) {
    console.error("Invalid pubkey: " + key);
    throw new Error();
  }
  var pubkey = Buffer.alloc(35);
  pubkey[0] = 0x21;
  pubkey[34] = 0xac;
  Buffer.from(key, "hex").copy(pubkey, 1);
  return pubkey;
};

exports.miningKeyToScript = function (key) {
  var keyBuffer = Buffer.from(key, "hex");
  return Buffer.concat([
    Buffer.from([0x76, 0xa9, 0x14]),
    keyBuffer,
    Buffer.from([0x88, 0xac]),
  ]);
};

/**
 * Output script for an address. With a network: bitcoinjs decodes it for
 * that network. Without one: a bech32/bech32m address of any prefix becomes
 * its witness program (OP_n <program>); otherwise it is treated as a base58
 * P2PKH address (P2SH cannot be told apart without a network - pool.js
 * asks the daemon for scripts instead wherever it can).
 */
function scriptForAddress(network, addr) {
  if (typeof network !== "undefined" && network !== null) {
    return Buffer.from(bitcoin.address.toOutputScript(addr, network));
  }
  var segwit = null;
  try {
    segwit = bitcoin.address.fromBech32(addr);
  } catch (e) {
    segwit = null;
  }
  if (segwit) {
    var program = Buffer.from(segwit.data);
    return Buffer.concat([
      Buffer.from([segwit.version === 0 ? 0x00 : 0x50 + segwit.version, program.length]),
      program,
    ]);
  }
  return Buffer.concat([
    Buffer.from([0x76, 0xa9, 0x14]),
    Buffer.from(bitcoin.address.fromBase58Check(addr).hash),
    Buffer.from([0x88, 0xac]),
  ]);
}

/**
 * Miners often put the CashAddr prefix in front of the address
 * ("bitcoincash:q...", "bitcoincashii:q...worker"). Usernames cannot carry
 * a ":" further on, so a leading "<letters>:" is dropped and the short form
 * (q... / p...) is what the pool sees for auth, shares and payouts.
 */
exports.stripAddressPrefix = function (name) {
  if (typeof name !== "string") return name;
  return name.replace(/^[A-Za-z]{2,30}:(?=[A-Za-z0-9])/, "");
};

exports.addressToScript = function (network, addr) {
  // Handle BCH CashAddr format (addresses starting with 'q', 'p', or 'bitcoincash:')
  try {
    if (addr.startsWith('q') || addr.startsWith('p') || addr.startsWith('bitcoincash:')) {
      addr = bchaddr.toLegacyAddress(addr);
    }
  } catch (e) {
    // If CashAddr conversion fails, continue with original address
  }

  return scriptForAddress(network, addr);
};

exports.getReadableHashRateString = function (hashrate) {
  var i = -1;
  var byteUnits = [" KH", " MH", " GH", " TH", " PH", " EH", " ZH", " YH"];
  do {
    hashrate = hashrate / 1024;
    i++;
  } while (hashrate > 1024);
  return hashrate.toFixed(2) + byteUnits[i];
};

exports.shiftMax256Right = function (shiftRight) {
  var arr256 = Array(256).fill(1);
  var arrLeft = Array(shiftRight).fill(0);
  arr256 = arrLeft.concat(arr256).slice(0, 256);

  var octets = [];
  for (var i = 0; i < 32; i++) {
    octets[i] = 0;

    var bits = arr256.slice(i * 8, i * 8 + 8);
    for (var f = 0; f < bits.length; f++) {
      var multiplier = Math.pow(2, f);
      octets[i] += bits[f] * multiplier;
    }
  }

  return Buffer.from(octets);
};

exports.bufferToCompactBits = function (startingBuff) {
  let bigNum = BigInt("0x" + startingBuff.toString("hex"));
  let buff = Buffer.from(bigNum.toString(16), "hex");

  if (buff[0] > 0x7f) {
    buff = Buffer.concat([Buffer.from([0x00]), buff]);
  }

  buff = Buffer.concat([Buffer.from([buff.length]), buff]);
  let compact = buff.slice(0, 4);
  return compact;
};

exports.bignumFromBuffer = function (buffer) {
  return BigInt("0x" + buffer.toString("hex"));
};

exports.bignumFromBitsBuffer = function (bitsBuff) {
  let numBytes = bitsBuff.readUInt8(0);
  let bigBits = BigInt("0x" + bitsBuff.slice(1).toString("hex"));
  let target = bigBits * BigInt(2) ** (BigInt(8) * BigInt(numBytes - 3));
  return target;
};

exports.bignumFromBitsHex = function (bitsString) {
  let bitsBuff = Buffer.from(bitsString, "hex");
  return exports.bignumFromBitsBuffer(bitsBuff);
};

exports.convertBitsToBuff = function (bitsBuff) {
  let target = exports.bignumFromBitsBuffer(bitsBuff);
  let resultBuff = Buffer.from(target.toString(16), "hex");
  let buff256 = Buffer.alloc(32);
  resultBuff.copy(buff256, buff256.length - resultBuff.length);
  return buff256;
};

exports.getTruncatedDiff = function (shift) {
  return exports.convertBitsToBuff(
    exports.bufferToCompactBits(exports.shiftMax256Right(shift))
  );
};

exports.getFounderRewardScript = function (network, addr) {
  return scriptForAddress(network, addr);
};