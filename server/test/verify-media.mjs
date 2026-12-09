import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync } from 'node:fs';
import { get } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { duplexPair } from 'node:stream';
import { chromium } from 'playwright';

const remote = process.argv[2];
const origin = remote ? new URL(remote).origin : 'http://audio.test';
const manifestPath = '/assets/audio/manifest.json';
const disk = (dir, url) => readFileSync(join(dir, url));
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const manifest = JSON.parse(disk('public', manifestPath));
const browser = await chromium.launch({channel: 'chrome', args: ['--autoplay-policy=no-user-gesture-required']});
try {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('requestfailed', req => errors.push(req.url() + ' ' + req.failure()?.errorText));
  if (!remote) {
    process.env.DATA_DIR = mkdtempSync(join(tmpdir(), 'audio-audit-'));
    const { server } = await import('../index.js');
    await page.route(origin + '/**', async route => {
      const req = route.request();
      const response = await new Promise((resolve, reject) => {
        get(req.url(), {headers: req.headers(), createConnection() {
          const [client, peer] = duplexPair();
          server.emit('connection', peer);
          return client;
        }}, res => {
          const chunks = [];
          res.on('data', chunk => chunks.push(chunk));
          res.on('end', () => resolve({status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks)}));
          res.on('error', reject);
        }).on('error', reject);
      });
      delete response.headers.connection;
      delete response.headers['transfer-encoding'];
      await route.fulfill(response);
    });
  }
  const res = await page.goto(origin + manifestPath);
  assert.equal(res.status(), 200);
  assert.match(res.headers()['content-type'], /application\/json/);
  assert.deepEqual(await res.json(), manifest);
  const license = await page.goto(origin + '/assets/audio/LICENSES.md');
  assert.equal(license.status(), 200);
  assert.equal((await license.body()).toString().replaceAll('\r\n','\n'), disk('public','/assets/audio/LICENSES.md').toString().replaceAll('\r\n','\n'));
  await page.addScriptTag({path:'node_modules/howler/dist/howler.js'});
  for (const track of ['bgm','voice','sfx']) {
    for (const e of Object.values(manifest[track])) {
      if (e.status !== 'approved') {
        assert.equal(e.file, null);
        console.log('SKIP', track, e.id, e.status);
        continue;
      }
      assert.equal(e.file, '/assets/audio/' + track + '/' + e.id + '.mp3');
      const file = join('public', e.file);
      const bytes = readFileSync(file);
      assert.ok(bytes.length > 128);
      assert.equal(sha(bytes), e.sha256);
      assert.equal(sha(disk('dist', e.file)), e.sha256);
      const probe = JSON.parse(execFileSync('ffprobe', ['-v','error','-count_frames','-show_streams','-show_format','-of','json',file]));
      const [stream] = probe.streams;
      assert.equal(stream.codec_name, 'mp3');
      assert.equal(probe.format.format_name, 'mp3');
      assert.ok(Number(stream.nb_read_frames) > 0 && Math.abs(Number(probe.format.duration)-e.duration_s)<0.25);
      execFileSync('ffmpeg',['-nostdin','-v','error','-xerror','-i',file,'-f','null','-']);
      const mediaResponse = page.waitForResponse(res => res.url() === origin + e.file && res.request().resourceType() === 'fetch');
      await page.evaluate(async ({file, duration, size}) => {
        const response = await fetch(file, {cache:'no-cache',redirect:'error'});
        const type = response.headers.get('content-type');
        if (response.status !== 200 || !/^audio\/mpeg\b/.test(type)) throw Error(file+' '+response.status+' '+type);
        const data = await response.arrayBuffer();
        if (data.byteLength !== size || Number(response.headers.get('content-length')) !== size) throw Error(file + ' size mismatch');
        const partial = await fetch(file, {headers:{Range:'bytes=0-15'}, redirect:'error', cache:'no-cache'});
        const prefix = new Uint8Array(await partial.arrayBuffer());
        if (partial.status !== 206 || partial.headers.get('content-range') !== 'bytes 0-15/' + size ||
            Number(partial.headers.get('content-length')) !== 16 || prefix.length !== 16 ||
            !prefix.every((byte, index) => byte === new Uint8Array(data)[index])) throw Error(file + ' invalid range response');
        const ctx = new AudioContext();
        try {
          const buffer = await ctx.decodeAudioData(data.slice(0));
          if (Math.abs(buffer.duration-duration)>0.25) throw Error('Decoded duration mismatch');
        } finally { await ctx.close(); }
        const audio = new Audio(file);
        audio.playbackRate = 8;
        const nativeEnd = new Promise((resolve,reject) => {
          audio.onended = resolve;
          audio.onerror = () => reject(Error('Native playback failed'));
        });
        let howl;
        try {
          await Promise.race([Promise.all([audio.play(),nativeEnd,new Promise((resolve,reject) => {
            howl = new Howl({src:[file],rate:4,onloaderror:(_,error)=>reject(Error(String(error))),onplayerror:(_,error)=>reject(Error(String(error))),onend:resolve});
            howl.play();
          })]),new Promise((_,reject)=>setTimeout(()=>reject(Error('Playback timeout')),35000))]);
        } finally { audio.pause(); howl?.unload(); }
      }, {file:e.file, duration:e.duration_s, size:bytes.length});
      assert.equal(sha(await (await mediaResponse).body()),e.sha256);
      console.log(['PASS',track,e.id,bytes.length,stream.sample_rate,stream.channels,probe.format.duration,stream.nb_read_frames].join(' '));
    }
  }
  assert.deepEqual(errors, []);
  const missing = await page.goto(origin + '/assets/audio/__missing__.mp3');
  assert.equal(missing.status(),404);
  assert.doesNotMatch(missing.headers()['content-type'],/html/);
} finally { await browser.close(); }
