import http from 'node:http';
import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { previewAccess } from './preview-access.js';

const template = readFileSync(new URL('./preview.html', import.meta.url), 'utf8');

export class PreviewServer {
  constructor(options) {
    this.port = options.port ?? 43188;
    this.getState = options.getState;
    this.onRefresh = options.onRefresh;
    this.onRead = options.onRead;
    this.getPreview = options.getPreview;
    this.getBundleCode = options.getBundleCode;
    this.access = options.access;
  }

  async respond(req, res) {
    const local = '127.0.0.1:' + this.port;
    const nonce = randomBytes(18).toString('base64');
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('Cross-Origin-Resource-Policy','same-origin');
    res.setHeader('Content-Security-Policy', "default-src 'none'; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'; script-src 'nonce-" + nonce + "'; connect-src 'self'; frame-ancestors 'none'");
    const send = (status, data) => {
      res.writeHead(status, {'Content-Type':'application/json; charset=utf-8'});
      res.end(JSON.stringify(data));
    };
    if (req.headers.host !== local || (req.headers.origin && req.headers.origin !== 'http://' + local)) {
      return send(403, {error:'Forbidden'});
    }
    const route = req.method + ' ' + req.url.split('?')[0];
    if (route === 'GET /') {
      const html = template.replaceAll('<script>', '<script nonce="' + nonce + '">')
        .replace('/*WIDGET*/', () => this.getBundleCode());
      res.writeHead(200, {'Content-Type':'text/html; charset=utf-8'});
      return res.end(html);
    }
    if (route === 'GET /api/status') {
      const {version,cdp} = this.getState();
      return send(200, {version,cdp:{connected:!!cdp?.connected,mounted:!!cdp?.mounted}});
    }
    if (!['GET /api/metrics','GET /api/preview','POST /api/refresh'].includes(route)) {
      return send(404, {error:'Not found'});
    }
    if (!this.access.accepts(req.headers.authorization)) return send(401, {error:'Preview authorization required'});
    if (route === 'GET /api/preview') return this.getPreview ? send(200,this.getPreview()) : send(404,{});
    if (route === 'POST /api/refresh') await this.onRefresh();
    else await this.onRead?.();
    // Recheck after asynchronous reads. The grant may have rotated or expired.
    if (!this.access.accepts(req.headers.authorization)) return send(401, {error:'Preview authorization required'});
    return send(200,this.getState());
  }

  async start() {
    this.server = http.createServer((req,res) => {
      this.respond(req,res).catch(() => {
        if (!res.headersSent) res.writeHead(500);
        res.end();
      });
    });
    await new Promise((resolve,reject) => {
      this.server.once('error',reject);
      this.server.listen(this.port,'127.0.0.1', () => {
        this.port = this.server.address().port;
        this.access ??= previewAccess(this.port);
        resolve();
      });
    });
    return this.port;
  }

  async stop() {
    if (!this.server) return;
    await new Promise(resolve=>this.server.close(resolve));
    this.server = null;
  }
}
