// Use macOS PDFKit locally. Paths come only from the native picker or a saved registration.
const { execFile } = require('node:child_process')
const exec = require('node:util').promisify(execFile)
const fs = require('node:fs/promises')
const { createHash } = require('node:crypto')
const script = `ObjC.import('PDFKit');ObjC.import('AppKit');
function run(args){
 const d=$.PDFDocument.alloc.initWithURL($.NSURL.fileURLWithPath(args[0]));
 if(!d||d.isLocked||!d.pageCount||d.pageCount>2500)throw Error('locked or invalid PDF');
 if(d.pageCount>Number(args[2]))return JSON.stringify(null);
 const page=Number(args[1]);
 if(page){
  if(page<1 || page>d.pageCount)throw Error('range');
  const img=d.pageAtIndex(page-1).thumbnailOfSizeForBox($.NSMakeSize(1400,1800),0);
  const bitmap=$.NSBitmapImageRep.imageRepWithData(img.TIFFRepresentation);
  const data=bitmap.representationUsingTypeProperties(4,$({}));
  if(data.length>6000000)throw Error('image too large');
  return ObjC.unwrap(data.base64EncodedStringWithOptions(0));
 }
 const pages=[];let total=0;
 for(let i=0;i<d.pageCount;i++){
   const t=ObjC.unwrap(d.pageAtIndex(i).string)||'';
   if((total+=t.length)>8000000)throw Error('text too long');
   pages.push(t);
 }
 return JSON.stringify(pages);
}`
async function signature(file) {
  const s = await fs.lstat(file)
  if (!s.isFile() || s.size > 256 * 1024 * 1024 || (await fs.realpath(file)) !== file)
    throw Error('invalid PDF path')
  return [s.dev, s.ino, s.size, s.mtimeMs, s.ctimeMs].join(':')
}
async function readPDF(file, page = 0, maxPages = 2500) {
  const { stdout } = await exec(
    '/usr/bin/osascript',
    ['-l', 'JavaScript', '-e', script, file, String(page), String(maxPages)],
    { timeout: page ? 15000 : 90000, maxBuffer: 40 * 1024 * 1024, encoding: 'utf8' },
  )
  if (!page) return JSON.parse(stdout)
  if (!stdout.startsWith('iVBOR')) throw Error('image')
  return 'data:image/png;base64,' + stdout.trim()
}
const digest = (text) => createHash('sha256').update(text).digest('hex')
module.exports = { signature, readPDF, digest }
