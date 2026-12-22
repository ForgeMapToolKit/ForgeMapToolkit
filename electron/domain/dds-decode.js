'use strict';
/**
 * dds-decode.js — synchronous DDS → raw RGBA decoder.
 *
 * props.js already carries a DDS decoder, but it is async and coupled to sharp
 * (it always ends in a PNG encode). The TerrainType auto-paint needs the *raw*
 * per-channel mask values, not a PNG, and needs them synchronously inside the
 * scmap read handler. This module is that decoder: same proven block logic
 * (DXT1/BC1, DXT3/BC2, DXT5/BC3, ATI2/BC5, uncompressed A8R8G8B8) lifted out and
 * returned as a flat RGBA Buffer.
 *
 * Exports: decodeDDSToRGBA(buffer, { maxSize }) -> { width, height, data: Buffer } | null
 *          decodeDDSCube(buffer)   -> { size, faces: [Buffer x6] } | null
 *            (faces in DDS order +X -X +Y -Y +Z -Z, which is also GL's)
 */

function decodeDXT1Block(src, offset, rgba, bx, by, w) {
  const c0 = src.readUInt16LE(offset), c1 = src.readUInt16LE(offset + 2);
  const r0=(c0>>11&31)*255/31|0, g0=(c0>>5&63)*255/63|0, b0=(c0&31)*255/31|0;
  const r1=(c1>>11&31)*255/31|0, g1=(c1>>5&63)*255/63|0, b1=(c1&31)*255/31|0;
  const cr=[r0,r1,0,0], cg=[g0,g1,0,0], cb=[b0,b1,0,0], ca=[255,255,255,255];
  if (c0 > c1) {
    cr[2]=(2*r0+r1)/3|0; cg[2]=(2*g0+g1)/3|0; cb[2]=(2*b0+b1)/3|0;
    cr[3]=(r0+2*r1)/3|0; cg[3]=(g0+2*g1)/3|0; cb[3]=(b0+2*b1)/3|0;
  } else {
    cr[2]=(r0+r1)/2|0; cg[2]=(g0+g1)/2|0; cb[2]=(b0+b1)/2|0;
    cr[3]=0; cg[3]=0; cb[3]=0; ca[3]=0;
  }
  const bits = src.readUInt32LE(offset + 4);
  for (let py=0; py<4; py++) for (let px=0; px<4; px++) {
    const x=bx+px, y=by+py; if (x>=w) continue;
    const idx=(bits>>(2*(py*4+px)))&3, p=(y*w+x)*4;
    rgba[p]=cr[idx]; rgba[p+1]=cg[idx]; rgba[p+2]=cb[idx]; rgba[p+3]=ca[idx];
  }
}

function decodeDXT3Block(src, offset, rgba, bx, by, w) {
  const alphaLo=src.readUInt32LE(offset), alphaHi=src.readUInt32LE(offset+4);
  decodeDXT1Block(src, offset+8, rgba, bx, by, w);
  for (let py=0; py<4; py++) for (let px=0; px<4; px++) {
    const x=bx+px, y=by+py; if (x>=w) continue;
    const i=py*4+px, word=i<8?alphaLo:alphaHi, shift=(i%8)*4;
    rgba[(y*w+x)*4+3]=((word>>shift)&0xF)*17;
  }
}

// The 48 index bits of a BC3/BC4 block as two 24-bit halves: texels 0-7
// sit in bytes 0-2, texels 8-15 in bytes 3-5, three bits each. Plain
// integers; a BigInt per block made an 8192² normal map take seconds.
function bc4Index(src, off, i) {
  const half = i < 8 ? src[off] | src[off+1] << 8 | src[off+2] << 16
                     : src[off+3] | src[off+4] << 8 | src[off+5] << 16;
  return (half >> ((i & 7) * 3)) & 7;
}

function decodeDXT5Block(src, offset, rgba, bx, by, w) {
  const a0=src[offset], a1=src[offset+1];
  const at=[a0,a1,0,0,0,0,0,0];
  if (a0>a1){for(let i=2;i<8;i++)at[i]=((8-i)*a0+(i-1)*a1)/7|0;}
  else{for(let i=2;i<6;i++)at[i]=((6-i)*a0+(i-1)*a1)/5|0;at[6]=0;at[7]=255;}
  decodeDXT1Block(src, offset+8, rgba, bx, by, w);
  for(let py=0;py<4;py++) for(let px=0;px<4;px++){
    const x=bx+px, y=by+py; if(x>=w) continue;
    rgba[(y*w+x)*4+3]=at[bc4Index(src, offset+2, py*4+px)];
  }
}

/**
 * Decode a DDS buffer to a flat RGBA Buffer (width*height*4 bytes).
 * Returns null for an unrecognised header / unsupported fourCC.
 */
function decodeDDSToRGBA(ddsBuffer, { maxSize = 0 } = {}) {
  if (!Buffer.isBuffer(ddsBuffer)) ddsBuffer = Buffer.from(ddsBuffer);
  if (ddsBuffer.length < 128 || ddsBuffer.toString('ascii', 0, 4) !== 'DDS ') return null;
  let w = ddsBuffer.readUInt32LE(16), h = ddsBuffer.readUInt32LE(12), base = 128;
  // maxSize: start at the file's first mip level no larger than that, so a
  // caller that shrinks the image anyway skips decoding the big levels. The
  // level is the file's own, the image the game samples at that size.
  if (maxSize > 0) {
    const mips = Math.max(1, ddsBuffer.readUInt32LE(28));
    for (let m = 1; m < mips && Math.max(w, h) > maxSize; m++) {
      const bytes = levelBytes(ddsBuffer, w, h);
      const nw = Math.max(1, w >> 1), nh = Math.max(1, h >> 1);
      if (!bytes || base + bytes + levelBytes(ddsBuffer, nw, nh) > ddsBuffer.length) break;
      base += bytes; w = nw; h = nh;
    }
  }
  return decodeSurface(ddsBuffer, base, w, h);
}

/** Bytes of one mip level of the file's format, or 0 when the format is unknown. */
function levelBytes(ddsBuffer, width, height) {
  const fourCC = ddsBuffer.toString('latin1', 84, 88);
  const blocks = Math.max(1, Math.ceil(width / 4)) * Math.max(1, Math.ceil(height / 4));
  if (ddsBuffer.readUInt32LE(84) === 0) return width * height * (ddsBuffer.readUInt32LE(88) / 8);
  if (fourCC === 'DXT1') return blocks * 8;
  if (fourCC === 'DXT3' || fourCC === 'DXT5' || fourCC === 'ATI2' || fourCC === 'BC5S') return blocks * 16;
  return 0;
}

/** The six faces of a cube map at full size. Each face carries its own mip chain. */
function decodeDDSCube(ddsBuffer) {
  if (!Buffer.isBuffer(ddsBuffer)) ddsBuffer = Buffer.from(ddsBuffer);
  if (ddsBuffer.length < 128 || ddsBuffer.toString('ascii', 0, 4) !== 'DDS ') return null;
  const DDSCAPS2_CUBEMAP_ALLFACES = 0xfe00;
  if ((ddsBuffer.readUInt32LE(112) & DDSCAPS2_CUBEMAP_ALLFACES) !== DDSCAPS2_CUBEMAP_ALLFACES) return null;
  const size = ddsBuffer.readUInt32LE(16);
  const mips = Math.max(1, ddsBuffer.readUInt32LE(28));
  let faceBytes = 0;
  for (let m = 0, s = size; m < mips; m++, s = Math.max(1, s >> 1)) faceBytes += levelBytes(ddsBuffer, s, s);
  if (!faceBytes || ddsBuffer.length < 128 + faceBytes * 6) return null;
  const faces = [];
  for (let f = 0; f < 6; f++) {
    const face = decodeSurface(ddsBuffer, 128 + f * faceBytes, size, size);
    if (!face) return null;
    faces.push(face.data);
  }
  return { size, faces };
}

/** One surface of `width` x `height` starting at byte `base`. */
function decodeSurface(ddsBuffer, base, width, height) {
  const fourCC = ddsBuffer.readUInt32LE(84);
  const rgba   = Buffer.alloc(width * height * 4, 0);

  // Uncompressed A8R8G8B8 / X8R8G8B8 (stored BGRA byte order)
  if (fourCC === 0) {
    const bpp   = ddsBuffer.readUInt32LE(88);
    const bytes = bpp / 8;
    for (let i = 0; i < width * height; i++) {
      const s = base + i * bytes;
      rgba[i*4]   = ddsBuffer[s+2] ?? 0; // R
      rgba[i*4+1] = ddsBuffer[s+1] ?? 0; // G
      rgba[i*4+2] = ddsBuffer[s]   ?? 0; // B
      rgba[i*4+3] = bytes >= 4 ? (ddsBuffer[s+3] ?? 255) : 255;
    }
    return { width, height, data: rgba };
  }

  const fourCCStr = Buffer.from([
    fourCC&0xFF, (fourCC>>8)&0xFF, (fourCC>>16)&0xFF, (fourCC>>24)&0xFF,
  ]).toString('ascii');

  const bw = Math.ceil(width/4), bh = Math.ceil(height/4);
  if (fourCCStr === 'DXT1') {
    for (let by=0;by<bh;by++) for (let bx=0;bx<bw;bx++)
      decodeDXT1Block(ddsBuffer, base+(by*bw+bx)*8, rgba, bx*4, by*4, width);
  } else if (fourCCStr === 'DXT3') {
    for (let by=0;by<bh;by++) for (let bx=0;bx<bw;bx++)
      decodeDXT3Block(ddsBuffer, base+(by*bw+bx)*16, rgba, bx*4, by*4, width);
  } else if (fourCCStr === 'DXT5') {
    for (let by=0;by<bh;by++) for (let bx=0;bx<bw;bx++)
      decodeDXT5Block(ddsBuffer, base+(by*bw+bx)*16, rgba, bx*4, by*4, width);
  } else if (fourCCStr === 'ATI2' || fourCCStr === 'BC5S') {
    // Two BC4 channels (R=X, G=Y). Rare for masks but supported for completeness.
    for (let by=0;by<bh;by++) for (let bx=0;bx<bw;bx++) {
      const off=base+(by*bw+bx)*16;
      const r0=ddsBuffer[off],r1=ddsBuffer[off+1];
      const rt=[r0,r1,0,0,0,0,0,0];
      if(r0>r1){for(let i=2;i<8;i++)rt[i]=((8-i)*r0+(i-1)*r1)/7|0;}
      else{for(let i=2;i<6;i++)rt[i]=((6-i)*r0+(i-1)*r1)/5|0;rt[6]=0;rt[7]=255;}
      const g0=ddsBuffer[off+8],g1=ddsBuffer[off+9];
      const gt=[g0,g1,0,0,0,0,0,0];
      if(g0>g1){for(let i=2;i<8;i++)gt[i]=((8-i)*g0+(i-1)*g1)/7|0;}
      else{for(let i=2;i<6;i++)gt[i]=((6-i)*g0+(i-1)*g1)/5|0;gt[6]=0;gt[7]=255;}
      for(let py=0;py<4;py++) for(let px=0;px<4;px++){
        const x=bx+px,y=by+py; if(x>=width) continue;
        const i=py*4+px, p=(y*width+x)*4;
        rgba[p]  =rt[bc4Index(ddsBuffer, off+2, i)];
        rgba[p+1]=gt[bc4Index(ddsBuffer, off+10, i)];
        rgba[p+2]=128; rgba[p+3]=255;
      }
    }
  } else {
    return null;
  }

  return { width, height, data: rgba };
}

module.exports = { decodeDDSToRGBA, decodeDDSCube };
