export function setMarkup(target, markup) {
    const tags = new Set(
      'style div span button strong section dl dt dd p i svg path circle ellipse rect g title header h1 h2 nav footer table thead tbody tr th td details summary input line polyline polygon defs linearGradient stop'.split(' ')
    );
    const entities = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: '\u00a0' };
    const decode = (s) =>
      s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi, (all, key) =>
        key[0] === '#'
          ? String.fromCodePoint(parseInt(key.slice(key[1]?.toLowerCase() === 'x' ? 2 : 1), key[1]?.toLowerCase() === 'x' ? 16 : 10))
          : entities[key] || all
      );
    const fragment = document.createDocumentFragment();
    const stack = [fragment];
    let offset = 0;
    const token = /<\/?([a-z][\w-]*)(\s[^<>]*?)?\s*\/?\s*>/gi;
    for (let match; (match = token.exec(markup)); ) {
      if (match.index > offset) {
        stack[stack.length - 1].append(document.createTextNode(decode(markup.slice(offset, match.index))));
      }
      const tag = match[1].toLowerCase();
      const closing = match[0][1] === '/';
      if (!tags.has(tag)) throw Error('Unsupported dashboard template element: ' + tag);
      if (closing) {
        if (stack.length === 1 || stack[stack.length - 1].localName !== tag) {
          throw Error('Unbalanced dashboard template');
        }
        stack.pop();
      } else {
        const parent = stack[stack.length - 1];
        const svg = tag === 'svg' || parent.namespaceURI === 'http://www.w3.org/2000/svg';
        const element = svg
          ? document.createElementNS('http://www.w3.org/2000/svg', tag)
          : document.createElement(tag);
        const attrs = match[2] || '';
        const attr = /([^\s=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s]+)))?/g;
        for (let a; (a = attr.exec(attrs)); ) {
          const name = a[1];
          if (name === '/' || /^on/i.test(name) || /^(src|href|srcdoc)$/i.test(name)) {
            throw Error('Unsupported dashboard template attribute');
          }
          element.setAttribute(name, decode(a[2] ?? a[3] ?? a[4] ?? ''));
        }
        parent.append(element);
        if (tag === 'style') {
          const end = markup.indexOf('</style>', token.lastIndex);
          if (end < 0) throw Error('Unclosed dashboard style');
          element.textContent = markup.slice(token.lastIndex, end);
          token.lastIndex = end + 8;
        } else if (!match[0].endsWith('/>')) {
          stack.push(element);
        }
      }
      offset = token.lastIndex;
    }
    if (stack.length !== 1) throw Error('Unclosed dashboard template');
    if (offset < markup.length) {
      fragment.append(document.createTextNode(decode(markup.slice(offset))));
    }
    target.replaceChildren(fragment);
  }
