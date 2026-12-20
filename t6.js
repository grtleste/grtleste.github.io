// GRT Robô · motor do SAP (WebGUI CJ20N) — v2.3.5 (20/12/2026), refeito a partir do processo do Thiago gravado ao vivo.
//  1. Abrir › diagrama › Abrir (Entrada) › operação › Síntese componentes.
//  2. Desce a lista item a item: para cada linha de código da planilha compara Centro, Depósito e Lote (quantidade não importa).
//     Corrige só o que está diferente (centro diferente: apaga depósito › centro › depósito) e dá UM Enter no fim da linha.
//     Requisição de compra / Sim / Avançar: confirma. Erro na linha: volta a linha ao original e segue para o próximo.
//  3. Fim da lista (linha sem material) › Copiar dados componentes › só Recebedor (Parceira) e Pto.descarga › Marcar tudo › Copiar.
//  4. Gravar › Sim em tudo. "Erro no controle de disponibilidade" = Falta de recurso › sai sem gravar.
//  Resultado por código: OK se ao menos uma linha deu certo; erro se todas deram erro (essas ficam como estavam).
(() => {
  if (window.__grtSapT6) return; window.__grtSapT6 = true; window.__grtTeste = true; window.__T6 = [];
  const out = (o) => { window.__T6.push(JSON.stringify(o)); };
  // espera: usa o relógio da extensão (funciona com a aba em segundo plano / tela bloqueada); o timer da página é só reserva
  const _pend = new Map(); let _sid = 0;
  window.addEventListener('message', (e) => { if (e.source === window && e.data && e.data.grtSapTick) { const f = _pend.get(e.data.id); if (f) { _pend.delete(e.data.id); f(); } } });
  const sleep = (ms) => new Promise((r) => { const id = ++_sid; _pend.set(id, r); window.postMessage({ grtSapSleep: 1, id, ms }, location.origin); setTimeout(() => { if (_pend.has(id)) { _pend.delete(id); r(); } }, ms + 1500); });
  const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
  const up = (s) => norm(s).toUpperCase();
  const vis = (e) => { if (!e || !e.isConnected) return false; const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== 'hidden'; };
  let parar = false;
  let estourou = false, saindo = false;
  const chk = () => { if (parar) throw new Error('parado'); if (estourou && !saindo) throw Object.assign(new Error('O SAP não respondeu a tempo (robô travaria)'), { st: 'Erro no SAP' }); };

  // ---- entrada na própria página (sem permissão especial) ----
  window.addEventListener('message', (e) => {
    if (e.source !== window || !e.data || !e.data.grtSapT6) return;
    if (e.data.t === 'go') go(e.data.run);
    if (e.data.t === 'stop') parar = true;
  });
  const mouse = (e, tipos) => tipos.forEach((t) => e.dispatchEvent(new MouseEvent(t, { bubbles: true, cancelable: true, view: window })));
  async function clicar(e, n = 1) { chk(); e.scrollIntoView({ block: 'center', inline: 'nearest' });
    if (n !== 2) { mouse(e, ['mousedown', 'mouseup', 'click']); await sleep(300); return; }
    // duplo clique completo (posição + contagem de cliques): é o que o SAP aceita para abrir o detalhe (testado 16/12)
    const b = e.getBoundingClientRect(), o = { bubbles: true, cancelable: true, view: window, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2, button: 0 };
    try { e.focus(); } catch (_) {}
    for (const [t, d] of [['mousedown', 1], ['mouseup', 1], ['click', 1], ['mousedown', 2], ['mouseup', 2], ['click', 2], ['dblclick', 2]]) e.dispatchEvent(new MouseEvent(t, { ...o, detail: d }));
    await sleep(300); }
  function escreverEm(i, v) { // digita como pessoa: apaga, e para cada letra keydown › keypress › valor › input › keyup; no fim change
    const kc = (ch) => ch.toUpperCase().charCodeAt(0);
    i.dispatchEvent(new FocusEvent('focusin', { bubbles: true })); i.focus();
    try { i.select(); } catch (_) {}
    const tecla = (tipo, key, code) => i.dispatchEvent(new KeyboardEvent(tipo, { key, code: key.length === 1 ? 'Key' + key.toUpperCase() : key, keyCode: code, which: code, charCode: tipo === 'keypress' ? code : 0, bubbles: true, cancelable: true }));
    // apaga o que tinha (Delete com tudo selecionado)
    tecla('keydown', 'Delete', 46); i.value = ''; i.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'deleteContentForward' })); tecla('keyup', 'Delete', 46);
    for (const ch of String(v)) {
      tecla('keydown', ch, kc(ch)); tecla('keypress', ch, ch.charCodeAt(0));
      i.value = i.value + ch;
      i.dispatchEvent(new InputEvent('input', { bubbles: true, data: ch, inputType: 'insertText' }));
      tecla('keyup', ch, kc(ch));
    }
    i.dispatchEvent(new Event('change', { bubbles: true }));
  }
  async function texto(s, i) { chk(); i = i || document.activeElement; if (!i || i.tagName !== 'INPUT') throw new Error('campo não está em edição'); escreverEm(i, s); await sleep(150); }
  async function sairCampo(i) { i = i || document.activeElement; if (i && i.tagName === 'INPUT') { i.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); i.blur(); } await sleep(300); }
  async function tecla(k) { chk(); const i = document.activeElement || document.body; const kc = { Enter: 13, Delete: 46, Escape: 27 }[k] || 0; const o = { key: k, code: k, keyCode: kc, which: kc, bubbles: true, cancelable: true }; ['keydown', 'keypress', 'keyup'].forEach((t) => i.dispatchEvent(new KeyboardEvent(t, o))); await sleep(300); }

  // ---- mensagens do SAP (barra de status / leitor de tela) ----
  let msgs = [];
  const alerta = () => document.getElementById('sapur-aria-alert');
  new MutationObserver(() => { const a = alerta(); const t = a && norm(a.textContent); if (t && msgs[msgs.length - 1] !== t) msgs.push(t); })
    .observe(document.documentElement, { childList: true, subtree: true, characterData: true });
  const novas = (desde) => msgs.slice(desde).join(' · ');
  const ERRO = /não existe|nao existe|não está|não foi|não previsto|inválid|bloquead|erro|não é possível|não permitid|não criad|não cadastr|não definid|falta/i;

  // ---- espera o SAP terminar (carregando) ----
  const ocupado = () => !!document.querySelector('.lsLoadingIndicator:not([style*="none"]), #ur-loading:not([style*="none"])') && [...document.querySelectorAll('.lsLoadingIndicator, #ur-loading')].some(vis);
  async function calmo(ms = 60000) { const t0 = Date.now(); let q = 0; await sleep(300); while (Date.now() - t0 < ms) { chk(); q = ocupado() ? 0 : q + 1; if (q >= 4) return; await sleep(250); } }
  async function ate(fn, ms = 30000) { const t0 = Date.now(); while (Date.now() - t0 < ms) { chk(); try { const v = fn(); if (v) return v; } catch (_) {} await sleep(250); } return null; }

  // ---- elementos ----
  const porTitulo = (re) => [...document.querySelectorAll('[title]')].filter(vis).find((e) => re.test(e.getAttribute('title')));
  const dialogo = () => [...document.querySelectorAll('[role=dialog]')].filter(vis).pop() || null;
  const botaoTxt = (raiz, re) => [...(raiz || document).querySelectorAll('[role=button],button,a,div[ct=B]')].filter(vis).find((b) => re.test(norm(b.textContent) || b.getAttribute('title') || ''));
  function campo(rotulo, raiz) { // input pelo texto do rótulo
    const re = rotulo instanceof RegExp ? rotulo : new RegExp('^' + rotulo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ':?$', 'i');
    const ls = [...(raiz || document).querySelectorAll('label, span')].filter((l) => vis(l) && re.test(norm(l.textContent)));
    for (const l of ls) {
      const f = l.getAttribute('for'); let i = f && document.getElementById(f);
      if (i && i.tagName !== 'INPUT') i = i.querySelector('input');
      if (i && vis(i)) return i;
    }
    return null;
  }
  const titulo = () => norm((document.getElementById('M0:35-title') || {}).textContent || document.title);
  const exibir = () => /exibir/i.test(titulo());
  const noProjeto = () => /diagrama rede|projeto/i.test(titulo()) && /\d{6,}/.test(titulo());

  // ---- números do SAP ("3-", "1,200-") e da planilha ("-3", "1.200,5") ----
  function num(s) { s = String(s == null ? '' : s).trim(); if (!s) return NaN; let neg = false; if (/-$/.test(s)) { neg = true; s = s.slice(0, -1); } if (/^-/.test(s)) { neg = !neg; s = s.slice(1); } s = s.replace(/\s/g, ''); if (s.includes(',')) s = s.replace(/\./g, '').replace(',', '.'); const n = parseFloat(s); return isNaN(n) ? NaN : (neg ? -n : n); }

  // ---- sair sem gravar / voltar ao Project Builder vazio ----
  async function sairSemGravar() { // sai sem gravar; se o SAP segurar por erro no campo, usa Cancelar
    saindo = true;
    try {
      for (let i = 0; i < 6; i++) {
        await calmo(15000);
        const d = dialogo();
        if (d) { const nao = botaoTxt(d, /^Não$/) || botaoTxt(d, /^Cancelar$/); if (nao) { await clicar(nao); continue; } }
        if (!noProjeto()) return true;
        const b = i < 2 ? (porTitulo(/^Encerrar|^Voltar/) || document.getElementById('M0:55::btn[15]')) : (porTitulo(/^Cancelar/) || porTitulo(/^Encerrar|^Voltar/));
        if (b) await clicar(b); else break;
      }
      await calmo(15000);
      return !noProjeto();
    } finally { saindo = false; }
  }

  // ---- abrir o diagrama (com nova tentativa se estiver bloqueado) ----
  async function abrir(diag) {
    for (let tent = 1; tent <= 4; tent++) {
      await sairSemGravar();
      const ab = await ate(() => porTitulo(/^Abrir$/) || porTitulo(/Abrir projeto/), 30000);
      if (!ab) throw new Error('Não achei o botão Abrir do Project Builder (a tela não é a CJ20N)');
      await clicar(ab); await calmo();
      const f = await ate(() => campo('Diagrama de rede', dialogo()), 15000);
      if (!f) throw new Error('Não abriu a janela "Abrir projeto"');
      await clicar(f); await texto(diag, f); await sairCampo(f);
      const en = porTitulo(/^Abrir \(Entrada\)/) || botaoTxt(dialogo(), /^Abrir$/); if (en) await clicar(en); else await tecla('Enter');
      await calmo(90000);
      const ok = await ate(() => new RegExp(diag).test(titulo()) || (dialogo() && /não existe|não encontrad/i.test(dialogo().textContent)), 30000);
      if (!ok || !new RegExp(diag).test(titulo())) { const t = novas(0); throw Object.assign(new Error('Diagrama não encontrado no SAP' + (t ? ' · ' + t : '')), { st: 'Erro no SAP' }); }
      if (!exibir()) return true;
      out({ t: 'log', msg: `diagrama ${diag} em modo exibir (bloqueado) · tentativa ${tent} de 4` });
      await sairSemGravar(); await sleep(15000);
    }
    throw Object.assign(new Error('Obra bloqueada no SAP (abriu em modo exibir nas 4 tentativas)'), { st: 'Obra bloqueada' });
  }

  // ---- árvore e síntese ----
  const operacoes = (diag) => [...document.querySelectorAll('[id^="tree#"] span, [id^="tree#"] div')].filter((e) => vis(e) && e.children.length === 0 && new RegExp('^' + diag + ' \\d{4}$').test(norm(e.textContent)));
  let ultSint = null;
  async function abrirSintese(diag, opTxt) {
    ultSint = { diag, opTxt };
    const op = await ate(() => operacoes(diag).find((e) => !opTxt || norm(e.textContent) === opTxt), 20000);
    if (!op) throw new Error('Não achei a operação na árvore do diagrama');
    // clica na denominação da mesma linha (à esquerda)
    const linha = op.closest('tr') || op.parentElement; const den = linha && [...linha.querySelectorAll('span,div')].find((e) => e.children.length === 0 && vis(e) && norm(e.textContent) && e !== op);
    await clicar(den || op); await calmo();
    const s = await ate(() => porTitulo(/^Síntese componentes|^Sintese componentes/i), 15000);
    if (!s) throw new Error('Não achei o botão Síntese de componentes');
    await clicar(s); await calmo();
    if (!await ate(() => grade(), 20000)) throw new Error('A lista de componentes não abriu');
  }
  function grade() {
    const nx = [...document.querySelectorAll('[id$="_vscroll-Nxt"]')].find((e) => { const G = e.id.replace('_vscroll-Nxt', ''); return !G.startsWith('tree') && document.getElementById(G + '[1,2]_c'); });
    if (!nx) return null; const G = nx.id.replace('_vscroll-Nxt', '');
    const col = {}; for (let k = 0; k < 90; k++) { const h = document.getElementById(G + '[0,' + k + ']') || document.getElementById(G + '[0,' + k + ']_c'); if (h) col[norm(h.textContent)] = k; }
    const ck = (re) => { for (const [n, k] of Object.entries(col)) if (re.test(n)) return k; return null; };
    return { G, item: ck(/^Item$/), mat: ck(/^Material$/), cen: ck(/^Centro$|^Cen/), qtd: ck(/^Qtd/), dep: ck(/^Depósito$|^Dep/), ctg: ck(/^Ctg/), res: ck(/^Reserva/), lote: ck(/^Lote$/), dnec: ck(/^Data nec/) };
  }
  const cel = (g, r, k) => document.getElementById(g.G + '[' + r + ',' + k + ']_c') || document.getElementById(g.G + '[' + r + ',' + k + ']');
  const val = (g, r, k) => { const e = k == null ? null : cel(g, r, k); if (!e) return ''; const i = e.tagName === 'INPUT' ? e : e.querySelector('input'); return norm(i ? i.value : e.textContent); };
  const linhas = (g) => { const o = []; if (!g) return o; for (let r = 1; r <= 60; r++) { if (!cel(g, r, g.mat) && !cel(g, r, g.item)) break; o.push(r); } return o; };
  const reais = (g) => linhas(g).filter((r) => val(g, r, g.mat)); // só linhas com material (o SAP cria linhas vazias no fim)
  const assin = (g) => reais(g).map((r) => val(g, r, g.item) + val(g, r, g.mat)).join(',');
  const itensVis = (g) => reais(g).map((r) => val(g, r, g.item)).filter(Boolean);
  // o SAP prende a rolagem da lista quando o cursor está numa célula dela: solta o cursor antes de rolar (testado no 6552367)
  async function soltaGrade(g) { const a = document.activeElement; if (a && a.id && g && a.id.startsWith(g.G)) { a.dispatchEvent(new FocusEvent('focusout', { bubbles: true })); try { a.blur(); } catch (_) {} await sleep(300); } }
  async function seta(g, dir) { await soltaGrade(g); const b = document.getElementById(g.G + (dir > 0 ? '_vscroll-Nxt' : '_vscroll-Prev')); if (!b) return false; const a = assin(g); ['mousedown', 'mouseup', 'click'].forEach((t) => b.dispatchEvent(new MouseEvent(t, { bubbles: true }))); for (let w = 0; w < 30; w++) { await sleep(200); if (assin(g) !== a) return true; } return false; }
  async function rolar(g, dir) { // uma página por vez, sem deixar linha escondida entre uma página e outra
    if (dir > 0 && fimLista(g)) return false; // fim da lista: não desce mais (o SAP só criaria linhas vazias)
    await soltaGrade(g);
    if (dir < 0) { // subir pela barra no modo modificar faz o SAP pular de volta para o fim (testado): sobe pela seta, várias linhas
      let moveu = false; for (let k = 0; k < 8; k++) { if (!(await seta(grade() || g, -1))) break; moveu = true; } return moveu;
    }
    const antes = itensVis(g), a = assin(g); const bar = document.getElementById(g.G + '_vscroll-bar'), h = document.getElementById(g.G + '_vscroll-hdl');
    let usou = false;
    if (bar && h) { const rb = bar.getBoundingClientRect(), rh = h.getBoundingClientRect(); const y = dir > 0 ? Math.min(rb.bottom - 2, rh.bottom + 4) : Math.max(rb.top + 2, rh.top - 4);
      if ((dir > 0 && y > rh.bottom) || (dir < 0 && y < rh.top)) { usou = true; ['mousedown', 'mouseup', 'click'].forEach((t) => bar.dispatchEvent(new MouseEvent(t, { bubbles: true, clientX: rb.left + rb.width / 2, clientY: y }))); } }
    if (!usou) return seta(g, dir);
    let mudou = false; for (let w = 0; w < 30; w++) { await sleep(200); if (assin(g) !== a) { mudou = true; break; } }
    if (!mudou) return seta(g, dir);
    for (let k = 0; k < 4; k++) { const agora = itensVis(grade() || g); if (!antes.length || agora.some((x) => antes.includes(x))) break; if (!(await seta(grade() || g, -dir))) break; } // volta até repetir uma linha
    return true;
  }
  const maxItem = (g) => Math.max(-1, ...linhas(g).filter((r) => val(g, r, g.mat)).map((r) => parseInt(val(g, r, g.item), 10)).filter((x) => !isNaN(x)));
  // fim da lista: no modo modificar o SAP cria linhas vazias no final (item sem material); passou delas, acabou
  const fimLista = (g) => linhas(g).some((r) => !val(g, r, g.mat));
  async function topo(g) { g = g || grade() || await ate(() => grade(), 20000); if (!g) return; let falhas = 0; for (let i = 0; i < 400 && falhas < 2; i++) { chk(); if (await rolar(g, -1)) falhas = 0; else falhas++; } }
  async function lerTudo() {
    let g = grade(); await topo(g); const vistos = {}; let falhas = 0;
    for (let i = 0; i < 600 && falhas < 2; i++) {
      chk(); g = grade();
      for (const r of linhas(g)) { const it = val(g, r, g.item); if (it) vistos[it] = { item: it, mat: val(g, r, g.mat).replace(/^0+/, ''), cen: val(g, r, g.cen), qtdTxt: val(g, r, g.qtd), qtd: num(val(g, r, g.qtd)), dep: val(g, r, g.dep) }; }
      if (fimLista(g)) break;
      { const m1 = maxItem(g); await rolar(g, 1); if (maxItem(grade() || g) > m1) falhas = 0; else falhas++; }
    }
    return Object.values(vistos);
  }
  async function irPara(item) { // vai direto: compara o número do item com os visíveis
    const n = parseInt(item, 10); let ultimo = '', repet = 0, reab = 0;
    for (let i = 0; i < 120; i++) {
      chk(); const g = grade(); if (!g) return null;
      const r = linhas(g).find((x) => val(g, x, g.item) === item); if (r) return { g, r };
      const vs = itensVis(g).map((x) => parseInt(x, 10)).filter((x) => !isNaN(x)); if (!vs.length) return null;
      const dir = n < Math.min(...vs) ? -1 : 1;
      if (dir < 0) { // sobe linha a linha pela seta (a barra e a síntese não voltam ao topo no modo modificar — testado)
        let achou = null; for (let k = 0; k < 600 && !achou; k++) { if (!(await seta(grade() || g, -1))) break; const g2 = grade(); const r2 = g2 && linhas(g2).find((x) => val(g2, x, g2.item) === item); if (r2) achou = { g: g2, r: r2 }; }
        if (achou) return achou; break;
      } // volta ao topo e desce (subir pela barra não funciona no modo modificar)
      if (dir > 0 && fimLista(g) && n > Math.max(...vs)) break; // alvo depois do último material: não existe
      if (dir > 0 && fimLista(g)) break;
      const mAntes = maxItem(g);
      const ok = await rolar(g, dir);
      const sig = assin(grade() || g); if (!ok || sig === ultimo || (dir > 0 && maxItem(grade() || g) <= mAntes)) { if (++repet >= 2) break; } else repet = 0; ultimo = sig;
    }
    // não achou pela ordem: varre tudo do topo
    let g = grade(); await topo(g); let falhas = 0;
    for (let i = 0; i < 600 && falhas < 2; i++) { g = grade(); const r = linhas(g).find((x) => val(g, x, g.item) === item); if (r) return { g, r }; if (fimLista(g)) break; const m1 = maxItem(g); await rolar(g, 1); if (maxItem(grade() || g) > m1) falhas = 0; else falhas++; }
    return null;
  }

  // ---- escolha das linhas (regra do sinal) ----
  function escolher(comps, it) {
    const cod = String(it.codigo).replace(/\D/g, '').replace(/^0+/, ''); const alvo = num(it.qtd);
    const mesmo = comps.filter((c) => c.mat === cod);
    if (!mesmo.length) return { st: 'Material não encontrado', msg: `O código ${it.codigo} não está no diagrama ${it.diagrama}` };
    const outroCentro = mesmo.filter((c) => up(c.cen) !== up(it.centro));
    if (!outroCentro.length) return { st: 'Sem alteração', msg: `Todas as linhas do ${it.codigo} já estão no ${it.centro}`, ja: mesmo };
    if (isNaN(alvo) || alvo === 0) return { st: 'Erro', msg: 'Quantidade da planilha vazia ou inválida' };
    const sinal = outroCentro.filter((c) => Math.sign(c.qtd) === Math.sign(alvo));
    if (!sinal.length) return { st: 'Material não encontrado', msg: `Nenhuma linha ${alvo < 0 ? 'negativa' : 'positiva'} do ${it.codigo} em centro diferente de ${it.centro}` };
    const bate = sinal.filter((c) => Math.abs(c.qtd - alvo) < 1e-6);
    return { sel: bate.length ? bate : sinal, regra: bate.length ? 'quantidade igual' : 'todas do mesmo sinal' };
  }

  // ---- edição de uma célula da lista (sem Enter) ----
  async function digitarCelula(item, kNome, v) { // kNome: 'cen' | 'dep' | 'lote'
    for (let t = 1; t <= 3; t++) {
      chk(); await calmo();
      const q = await acharItem(item); if (!q) throw new Error(`Item ${item} sumiu da lista`);
      const e = cel(q.g, q.r, q.g[kNome]); if (!e) throw new Error(`coluna ${kNome} não encontrada`);
      await clicar(e); await sleep(400);
      let a = document.activeElement; if (!a || a.tagName !== 'INPUT') { const i2 = cel(q.g, q.r, q.g[kNome]); a = i2 && (i2.tagName === 'INPUT' ? i2 : i2.querySelector('input')); }
      if (!a || a.tagName !== 'INPUT' || a.readOnly || a.disabled) { if (t === 3) return 'travado'; continue; }
      await texto(v || '', a); await sleep(200); await sairCampo(a); await sleep(250);
      const q2 = await acharItem(item); if (q2 && up(val(q2.g, q2.r, q2.g[kNome])) === up(v || '')) return true;
    }
    return false;
  }
  async function acharItem(item) { let g = grade(); let r = g && linhas(g).find((x) => val(g, x, g.item) === item); if (r) return { g, r }; const q = await irPara(item); return q || null; }

  // janelas depois do Enter da linha: Requisição de compra › Avançar; Sim/Avançar/OK em qualquer outra; erro › devolve o texto
  async function popupsLinha() {
    for (let i = 0; i < 8; i++) {
      await calmo(); const d = dialogo(); if (!d) return null;
      const t = norm(d.textContent);
      if (/Requisição de compra/i.test(t)) { const r = [...d.querySelectorAll('[role=radio], input[type=radio], span')].find((x) => /Reserva p\/diag/i.test(norm(x.textContent || x.getAttribute('aria-label') || ''))); if (r && r.getAttribute('aria-checked') === 'false') await clicar(r); }
      const b = botaoTxt(d, /^Sim$/) || botaoTxt(d, /^Avançar$/) || porTitulo(/^Avançar/) || botaoTxt(d, /^Continuar$|^OK$/);
      if (b && !/^Erro|erro no/i.test(t)) { await clicar(b); continue; }
      if (b) await clicar(b);
      return { st: classificar(t), msg: t.replace(/^.*?ph\{\}/, '').slice(0, 300) };
    }
    return { st: 'Erro no SAP', msg: 'Janela do SAP não fechou' };
  }
  // Enter com o cursor na última célula mexida, janelas, e o que o SAP respondeu
  async function enterLinha(item, kUltimo) {
    const q = await acharItem(item); if (!q) throw new Error(`Item ${item} sumiu da lista`);
    const e = cel(q.g, q.r, q.g[kUltimo]); const inp = e && (e.tagName === 'INPUT' ? e : e.querySelector('input'));
    if (inp) { await clicar(e); await sleep(200); try { inp.focus(); } catch (_) {} }
    const m1 = msgs.length;
    await tecla('Enter'); await calmo(); await sleep(400);
    const pp = await popupsLinha();
    const t = novas(m1);
    return { erro: pp ? pp.msg : (ERRO.test(t) ? t : ''), st: pp ? pp.st : classificar(t) };
  }
  const valoresLinha = (g, r) => ({ cen: up(val(g, r, g.cen)), dep: up(val(g, r, g.dep)), lote: g.lote == null ? '' : up(val(g, r, g.lote)) });
  // aplica centro/depósito/lote numa linha: só o que estiver diferente; um Enter só no fim
  async function aplicarLinha(item, quer, tem) {
    let ult = null;
    if (quer.cen && quer.cen !== tem.cen) { // centro diferente: apaga depósito › centro › depósito
      const a = await digitarCelula(item, 'dep', ''); if (a !== true) return { erro: 'não consegui apagar o depósito' };
      if ((await digitarCelula(item, 'cen', quer.cen)) !== true) return { erro: `não consegui digitar o centro ${quer.cen}` };
      ult = 'cen';
      if (quer.dep) { if ((await digitarCelula(item, 'dep', quer.dep)) !== true) return { erro: `não consegui digitar o depósito ${quer.dep}` }; ult = 'dep'; }
    } else if (quer.dep && quer.dep !== tem.dep) { if ((await digitarCelula(item, 'dep', quer.dep)) !== true) return { erro: `não consegui digitar o depósito ${quer.dep}` }; ult = 'dep'; }
    if (quer.lote && quer.lote !== tem.lote) {
      const l = await digitarCelula(item, 'lote', quer.lote);
      if (l === 'travado') return { erro: `lote travado em ${tem.lote || '(vazio)'}`, st: 'Lote inválido', semEnter: !ult };
      if (l !== true) return { erro: `não consegui digitar o lote ${quer.lote}`, st: 'Lote inválido' };
      ult = 'lote';
    }
    if (!ult) return { nada: true };
    const r = await enterLinha(item, ult);
    if (r.erro) return { erro: r.erro, st: r.st };
    const q = await acharItem(item); if (!q) return { erro: 'item sumiu depois do Enter' };
    const v = valoresLinha(q.g, q.r);
    if ((quer.cen && v.cen !== quer.cen) || (quer.dep && v.dep !== quer.dep) || (quer.lote && v.lote !== quer.lote)) return { erro: `ficou ${v.cen} ${v.dep || 'sem depósito'} ${v.lote || 'sem lote'}` };
    return { ok: true };
  }
  // volta a linha ao que era (se o SAP não aceitar, o diagrama sai sem gravar)
  async function voltarLinha(item, orig) {
    const q = await acharItem(item); if (!q) throw Object.assign(new Error(`Item ${item}: não consegui voltar ao original (sumiu)`), { st: 'Erro no SAP' });
    const agora = valoresLinha(q.g, q.r);
    if (agora.cen === orig.cen && agora.dep === orig.dep && agora.lote === orig.lote && !dialogo()) return;
    const quer = { cen: orig.cen, dep: orig.dep, lote: orig.lote };
    let ult = null;
    if (agora.cen !== orig.cen) { await digitarCelula(item, 'dep', ''); await digitarCelula(item, 'cen', orig.cen); ult = 'cen'; await digitarCelula(item, 'dep', orig.dep); ult = 'dep'; }
    else if (agora.dep !== orig.dep) { await digitarCelula(item, 'dep', orig.dep); ult = 'dep'; }
    if (agora.lote !== orig.lote) { const l = await digitarCelula(item, 'lote', orig.lote); if (l === true) ult = 'lote'; }
    if (ult) { const r = await enterLinha(item, ult); if (r.erro) throw Object.assign(new Error(`Item ${item}: o SAP não aceitou voltar ao original (${r.erro})`), { st: r.st || 'Erro no SAP' }); }
    const q2 = await acharItem(item); const v = q2 && valoresLinha(q2.g, q2.r);
    if (!v || v.cen !== quer.cen || v.dep !== quer.dep) throw Object.assign(new Error(`Item ${item}: não consegui voltar ao original`), { st: 'Erro no SAP' });
  }

  // ---- Copiar dados componentes: só Recebedor e Ponto de descarga, para todos os itens ----
  async function copiarRecebedorPonto(rec, pto) {
    const b = porTitulo(/^Copiar dados componentes/); if (!b) throw Object.assign(new Error('Não achei o botão Copiar dados componentes'), { st: 'Erro no SAP' });
    await clicar(b); await calmo();
    const d = await ate(() => { const x = dialogo(); return x && /Copiar dados de componentes/i.test(x.textContent) ? x : null; }, 20000);
    if (!d) throw Object.assign(new Error('A janela Copiar dados de componentes não abriu'), { st: 'Erro no SAP' });
    const xs = (re) => [...(dialogo() || d).querySelectorAll('[title]')].filter((e) => vis(e) && re.test(e.getAttribute('title'))).sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left);
    const desm = xs(/^Desmarcar tudo/)[0]; if (desm) { await clicar(desm); await calmo(); }
    // marca só Recebedor e Pto.descarga: a janela se redesenha a cada clique, então busca cada caixa de novo pelo id e confere (até 4 passadas)
    const cbs = () => [...(dialogo() || d).querySelectorAll('[role=checkbox]')].filter((e) => /:1$/.test(e.id));
    const quer = (e) => { const lab = norm(e.getAttribute('aria-label')); return lab === 'Recebedor' || /^Pto\.? ?descarga/i.test(lab); };
    const errados = () => cbs().filter((e) => (e.getAttribute('aria-checked') === 'true') !== quer(e)).map((e) => e.id);
    for (let pass = 0; pass < 4 && errados().length; pass++) {
      for (const id of errados()) { const e = document.getElementById(id); if (!e) continue; if ((e.getAttribute('aria-checked') === 'true') === quer(e)) continue; await clicar(e); await calmo(); await sleep(300); }
    }
    const ok = cbs().length > 0 && !errados().length && cbs().some((e) => quer(e) && e.getAttribute('aria-checked') === 'true');
    if (!ok) throw Object.assign(new Error('Não consegui deixar marcados só Recebedor e Ponto de descarga'), { st: 'Erro no SAP' });
    const fr = [...(dialogo() || d).querySelectorAll('input')].find((i) => /^Recebedor da mercadoria/i.test(i.getAttribute('title') || ''));
    const fp = [...(dialogo() || d).querySelectorAll('input')].find((i) => /^Ponto de descarga/i.test(i.getAttribute('title') || ''));
    if (!fr || !fp) throw Object.assign(new Error('Campos Recebedor/Ponto de descarga não encontrados na janela'), { st: 'Erro no SAP' });
    await clicar(fr); await texto(up(rec), fr); await sairCampo(fr); await calmo();
    await clicar(fp); await texto(up(pto), fp); await sairCampo(fp); await calmo();
    const marca = xs(/^Marcar tudo/).pop(); if (!marca) throw Object.assign(new Error('Não achei o Marcar tudo dos itens'), { st: 'Erro no SAP' });
    await clicar(marca); await calmo(); await sleep(500);
    const m0 = msgs.length;
    const cp = porTitulo(/^Copiar dados de componentes \(/) || botaoTxt(dialogo() || d, /^Copiar dados de componentes$/);
    if (!cp) throw Object.assign(new Error('Não achei o botão Copiar dados de componentes'), { st: 'Erro no SAP' });
    await clicar(cp); await calmo(); await sleep(500);
    const pp = await popupsLinha(); if (pp) throw Object.assign(new Error('Copiar recebedor/ponto: ' + pp.msg), { st: pp.st });
    const t = novas(m0); if (ERRO.test(t)) throw Object.assign(new Error('Copiar recebedor/ponto: ' + t), { st: classificar(t) });
  }

  function classificar(t) {
    if (/orçamento|disponibilidade/i.test(t)) return 'Falta de recurso';
    if (/lote/i.test(t)) return 'Lote inválido';
    if (/depósito|T001L/i.test(t)) return 'Material não cadastrado no depósito';
    if (/centro|T001W|MARC/i.test(t)) return 'Material não cadastrado no centro';
    if (/bloque/i.test(t)) return 'Obra bloqueada';
    return 'Erro no SAP';
  }

  // ---- gravar: Sim em tudo; "Erro no controle de disponibilidade" = falta de recurso (sai sem gravar) ----
  async function gravar() {
    if (window.__grtTeste) throw Object.assign(new Error('TESTE: chegou na gravação (não gravou)'), { st: 'Teste', teste: true });
    const m0 = msgs.length;
    if (dialogo()) { const p = await popupsLinha(); if (p) throw Object.assign(new Error(p.msg), { st: p.st }); } // fecha janela que tenha ficado aberta
    await soltaGrade(grade());
    const gr = porTitulo(/^Gravar\b/i) || porTitulo(/\(Ctrl\+S\)/i) || botaoTxt(document, /^Gravar$/)
      || [...document.querySelectorAll('div,span,a,button')].filter(vis).find((e) => e.children.length <= 1 && norm(e.textContent) === 'Gravar' && !e.closest('[role=dialog]'));
    if (gr) await clicar(gr);
    else { // como o Thiago faz: Ctrl+S
      const alvo = document.activeElement && document.activeElement !== document.body ? document.activeElement : document.body;
      const o = { key: 's', code: 'KeyS', keyCode: 83, which: 83, ctrlKey: true, bubbles: true, cancelable: true };
      ['keydown', 'keypress', 'keyup'].forEach((t) => alvo.dispatchEvent(new KeyboardEvent(t, o)));
    }
    if (!(await ate(() => dialogo() || !noProjeto() || /gravad/i.test(novas(m0)), 20000))) throw Object.assign(new Error('Não achei o botão Gravar e o Ctrl+S não respondeu'), { st: 'Erro no SAP' });
    const t0 = Date.now(); let quieto = 0;
    while (Date.now() - t0 < 180000) {
      chk(); await sleep(400); const d = dialogo();
      if (d) {
        quieto = 0; const t = norm(d.textContent);
        const sim = botaoTxt(d, /^Sim$/);
        if (sim) { await clicar(sim); await sleep(800); continue; } // inclui "Aviso na verif. orçamento… Gravar? Sim"
        if (/erro no controle de disponibilidade|orçamento/i.test(t)) { const av = botaoTxt(d, /^Avançar$/) || porTitulo(/^Avançar/); if (av) await clicar(av); await sleep(1500); throw Object.assign(new Error('Falta de recurso: ' + t.replace(/^.*?ph\{\}/, '').slice(0, 250)), { st: 'Falta de recurso' }); }
        const av = botaoTxt(d, /^Avançar$|^Continuar$|^OK$/) || porTitulo(/^Avançar/); if (av) { await clicar(av); await sleep(800); continue; }
        throw Object.assign(new Error(t.slice(0, 300)), { st: 'Erro no SAP' });
      }
      const t = novas(m0);
      if (/erro no controle de disponibilidade/i.test(t)) throw Object.assign(new Error('Falta de recurso: ' + t), { st: 'Falta de recurso' });
      if (!noProjeto() || /gravad/i.test(t)) return t;
      if (++quieto > 75) break;
    }
    throw Object.assign(new Error('Não confirmou a gravação' + (novas(m0) ? ' · ' + novas(m0) : '')), { st: 'Erro no SAP' });
  }

  // ---- um diagrama: desce a lista, corrige linha a linha, copia recebedor/ponto, grava ----
  async function procDiag(diag, its, dry, res) {
    const mIni = msgs.length;
    await abrir(diag);
    const ops = operacoes(diag).map((e) => norm(e.textContent));
    if (!ops.length) throw new Error('Diagrama sem operação na árvore');
    const cod = (it) => String(it.codigo).replace(/\D/g, '').replace(/^0+/, '');
    const porCod = {}; for (const it of its) (porCod[cod(it)] || (porCod[cod(it)] = [])).push(it);
    const est = {}; for (const c of Object.keys(porCod)) est[c] = { linhas: 0, ok: 0, iguais: 0, erros: [], feitos: [] };
    const rec = (its.find((x) => x.recebedor) || {}).recebedor || '', pto = (its.find((x) => x.ponto) || {}).ponto || '';
    const resultado = (c) => {
      const E = est[c];
      if (!E.linhas) return { st: 'Material não encontrado', msg: `O código ${c} não está no diagrama ${diag}` };
      if (E.ok) return { st: dry ? 'Simulado' : 'Ajustado', msg: `${E.ok} linha(s) ${dry ? 'a ajustar' : 'ajustada(s)'}: ${E.feitos.join('; ')}${E.erros.length ? ` · ${E.erros.length} linha(s) com erro ficaram como estavam` : ''}` };
      if (E.erros.length) { const e0 = E.erros[0]; return { st: e0.st || classificar(e0.msg), msg: E.erros.map((x) => `Item ${x.item}: ${x.msg}`).join(' · ').slice(0, 400) + ' · ficou como estava' }; }
      return { st: 'Sem alteração', msg: `Centro, depósito e lote já estavam conforme a planilha (${E.iguais} linha(s))` };
    };
    let mexeu = false, copiou = false;
    try {
      for (const op of ops) {
        await abrirSintese(diag, op); let g = grade(); await topo(g);
        if (g && g.lote == null) throw Object.assign(new Error('Coluna Lote não encontrada na lista de componentes'), { st: 'Erro no SAP' });
        const feitos = new Set(); let falhas = 0, achouNaOp = false;
        for (let i = 0; i < 800 && falhas < 2; i++) {
          chk(); g = grade() || await ate(() => grade(), 20000);
          if (!g) throw Object.assign(new Error('A lista de componentes não carregou'), { st: 'Erro no SAP' });
          for (const r of linhas(g)) {
            const gg = grade() || g; const item = val(gg, r, gg.item), mat = val(gg, r, gg.mat).replace(/^0+/, '');
            if (!item || !mat || feitos.has(item) || !porCod[mat]) continue;
            feitos.add(item); achouNaOp = true;
            const it = porCod[mat][0]; const E = est[mat]; E.linhas++;
            const q0 = await acharItem(item); if (!q0) continue;
            const orig = valoresLinha(q0.g, q0.r);
            const quer = { cen: up(it.centro), dep: up(it.deposito), lote: up(it.lote) };
            const difere = (quer.cen && quer.cen !== orig.cen) || (quer.dep && quer.dep !== orig.dep) || (quer.lote && quer.lote !== orig.lote);
            if (!difere) { E.iguais++; continue; }
            const desc = `${item} (${orig.cen} ${orig.dep || '-'} ${orig.lote || '-'} → ${quer.cen || orig.cen} ${quer.dep || orig.dep} ${quer.lote || orig.lote})`;
            if (dry) { E.feitos.push(desc); E.ok++; continue; }
            out({ t: 'log', msg: `${diag} · item ${item} · ${desc}` });
            const r1 = await aplicarLinha(item, quer, orig);
            if (r1.ok) { E.ok++; E.feitos.push(desc); mexeu = true; continue; }
            if (r1.nada) { E.iguais++; continue; }
            E.erros.push({ item, msg: r1.erro, st: r1.st });
            out({ t: 'log', msg: `${diag} · item ${item} · erro: ${String(r1.erro).slice(0, 100)} · voltando ao original` });
            await voltarLinha(item, orig);
          }
          if (fimLista(grade() || g)) break;
          { const m1 = maxItem(grade() || g); await rolar(grade() || g, 1); const m2 = maxItem(grade() || g); if (m2 > m1) falhas = 0; else falhas++; }
        }
        // recebedor e ponto de descarga: uma vez por operação, para todos os itens
        if (achouNaOp && !dry && (rec || pto)) { out({ t: 'log', msg: `${diag} · recebedor ${up(rec)} e ponto ${up(pto)} em todos os itens` }); await copiarRecebedorPonto(rec, pto); copiou = true; }
      }
      // resultado por código
      if (dry || (!mexeu && !copiou)) { for (const it of its) res[it.key] = resultado(cod(it)); await sairSemGravar(); return null; }
      out({ t: 'log', msg: `${diag} · gravando` });
      let t; try { t = await gravar(); } catch (e) { e.naGravacao = true; throw e; }
      for (const it of its) { const r = resultado(cod(it)); if (/Sem alteração/.test(r.st) && copiou) r.msg += ' · recebedor/ponto atualizados'; res[it.key] = { ...r, msg: r.msg + (t && r.st === 'Ajustado' ? ' · SAP: ' + t.slice(0, 120) : '') }; }
      return null;
    } catch (e) {
      if (String(e.message) === 'parado') throw e;
      try { await sairSemGravar(); } catch (_) {}
      // o que vale é o SAP: se ele disse que gravou, o resultado é gravado
      const disse = novas(mIni);
      if (!dry && !e.teste && /gravad/i.test(disse) && !/não.{0,20}gravad/i.test(disse)) {
        for (const it of its) { const r = resultado(cod(it)); res[it.key] = { ...r, st: r.st === 'Sem alteração' ? 'Ajustado' : r.st, msg: r.msg + ' · SAP: dados gravados' }; }
        return null;
      }
      const st = e.st || classificar(e.message), msg = String(e.message || e).slice(0, 400) + (e.teste ? '' : ' · saiu sem gravar');
      if (e.teste) { for (const it of its) { const E = est[cod(it)]; res[it.key] = { st: 'Teste', msg: `${E.ok} ok, ${E.erros.length} erro(s), ${E.iguais} já certas · ${E.feitos.join('; ')} ${E.erros.map((x) => `Item ${x.item}: ${x.msg}`).join(' · ')}`.slice(0, 600) }; } return null; }
      for (const it of its) res[it.key] = { st, msg };
      return null;
    }
  }
  async function procDiagTodos(diag, its, dry, res) { await procDiag(diag, its, dry, res); }
  // ===== INSERÇÃO de material na reserva (processo do Thiago, 20/12): linha nova no fim da lista de componentes =====
  const hoje = () => { const d = new Date(); return String(d.getDate()).padStart(2, '0') + '.' + String(d.getMonth() + 1).padStart(2, '0') + '.' + d.getFullYear(); };
  const qtdSap = (q) => { let n = num(q); if (isNaN(n)) return String(q || ''); const neg = n < 0; n = Math.round(Math.abs(n) * 1000) / 1000; return String(n).replace('.', ',') + (neg ? '-' : ''); };
  async function celula(r, kNome, v, confere = true) { // digita na linha r (sem rolar a lista)
    for (let t = 1; t <= 3; t++) {
      chk(); await calmo(); const g = grade(); if (!g || g[kNome] == null) throw new Error('coluna ' + kNome + ' não encontrada');
      const e = cel(g, r, g[kNome]); if (!e) throw new Error('célula não encontrada');
      await clicar(e); await sleep(300);
      let a = document.activeElement; if (!a || a.tagName !== 'INPUT') { const i2 = cel(g, r, g[kNome]); a = i2 && (i2.tagName === 'INPUT' ? i2 : i2.querySelector('input')); }
      if (!a || a.tagName !== 'INPUT' || a.readOnly || a.disabled) { if (t === 3) return false; continue; }
      await texto(v, a); await sleep(150); await sairCampo(a); await sleep(200);
      if (!confere) return true;
      const g2 = grade(); if (g2 && up(val(g2, r, g2[kNome])) === up(v)) return true;
    }
    return false;
  }
  async function popupsInsercao() { // Requisição de compra › Avançar · Advertência (data no passado) › Avançar · erro › devolve
    for (let i = 0; i < 12; i++) {
      await calmo(); const d = dialogo(); if (!d) return null;
      const t = norm(d.textContent);
      if (/Requisição de compra/i.test(t)) { const r = [...d.querySelectorAll('[role=radio], input[type=radio], span')].find((x) => /Reserva p\/diag/i.test(norm(x.textContent || x.getAttribute('aria-label') || ''))); if (r && r.getAttribute('aria-checked') === 'false') await clicar(r); }
      if (/Requisição de compra|Advertência|no passado|Aviso/i.test(t)) { const b = botaoTxt(d, /^Avançar$/) || botaoTxt(d, /^Sim$/) || porTitulo(/^Avançar/); if (b) { await clicar(b); continue; } await tecla('Enter'); continue; }
      const b = botaoTxt(d, /^Avançar$|^OK$|^Continuar$/); if (b) await clicar(b);
      return t.replace(/^.*?ph\{\}/, '').slice(0, 300);
    }
    return 'Janela do SAP não fechou';
  }
  async function linhaVazia() { // vai até o fim da lista e devolve a primeira linha sem material
    let g = grade(); for (let i = 0; i < 800 && g && !fimLista(g); i++) { if (!(await rolar(g, 1))) break; g = grade(); }
    g = grade(); const r = g && linhas(g).find((x) => !val(g, x, g.mat));
    return r || null;
  }
  async function procInserir(diag, its, dry, res) {
    const mIni = msgs.length; const feitos = []; let atual = null;
    const rec = (its.find((x) => x.recebedor) || {}).recebedor || '', pto = (its.find((x) => x.ponto) || {}).ponto || '';
    await abrir(diag);
    const ops = operacoes(diag).map((e) => norm(e.textContent)); if (!ops.length) throw new Error('Diagrama sem operação na árvore');
    try {
      await abrirSintese(diag, ops[0]);
      const g0 = grade(); if (!g0 || g0.dnec == null || g0.ctg == null) throw Object.assign(new Error('Colunas Ctg.item / Data nec. não encontradas na lista'), { st: 'Erro no SAP' });
      for (const it of its) {
        atual = it; const cod = String(it.codigo).replace(/\D/g, '');
        out({ t: 'log', msg: `${diag} · inserindo ${cod} · ${qtdSap(it.qtd)}` });
        if (dry) { feitos.push(it); continue; }
        const r = await linhaVazia(); if (!r) throw Object.assign(new Error('Não achei linha vazia no fim da lista'), { st: 'Erro no SAP' });
        const m0 = msgs.length;
        if (!(await celula(r, 'mat', cod, false))) throw Object.assign(new Error(`não consegui digitar o material ${cod}`), { st: 'Erro no SAP' });
        if (!(await celula(r, 'cen', up(it.centro)))) throw Object.assign(new Error(`não consegui digitar o centro ${it.centro}`), { st: 'Erro no SAP' });
        if (!(await celula(r, 'qtd', qtdSap(it.qtd), false))) throw Object.assign(new Error('não consegui digitar a quantidade'), { st: 'Erro no SAP' });
        if (!(await celula(r, 'ctg', 'L'))) throw Object.assign(new Error('não consegui digitar o Ctg.item L'), { st: 'Erro no SAP' });
        if (it.deposito && !(await celula(r, 'dep', up(it.deposito)))) throw Object.assign(new Error(`não consegui digitar o depósito ${it.deposito}`), { st: 'Erro no SAP' });
        if (it.lote && !(await celula(r, 'lote', up(it.lote)))) throw Object.assign(new Error(`não consegui digitar o lote ${it.lote}`), { st: 'Lote inválido' });
        await tecla('Enter'); await calmo(); await sleep(400);
        let er = await popupsInsercao(); const t1 = novas(m0);
        if (!er && ERRO.test(t1) && !/no passado/i.test(t1)) er = t1;
        if (er) throw Object.assign(new Error(`${cod}: ${er}`), { st: classificar(er) });
        // data de necessidade = hoje
        const g1 = grade(); const item = g1 ? val(g1, r, g1.item) : '';
        if (!item || val(g1, r, g1.mat).replace(/^0+/, '') !== cod.replace(/^0+/, '')) throw Object.assign(new Error(`${cod}: a linha não ficou no SAP`), { st: 'Erro no SAP' });
        await celula(r, 'dnec', hoje(), false); await tecla('Enter'); await calmo(); await sleep(300);
        const er2 = await popupsInsercao(); if (er2) throw Object.assign(new Error(`${cod} (data nec.): ${er2}`), { st: classificar(er2) });
        feitos.push({ ...it, item }); atual = null;
      }
      if (dry) { for (const it of its) res[it.key] = { st: 'Simulado', msg: 'Inseriria ' + String(it.codigo) }; await sairSemGravar(); return null; }
      if (rec || pto) { out({ t: 'log', msg: `${diag} · recebedor ${up(rec)} e ponto ${up(pto)}` }); await copiarRecebedorPonto(rec, pto); }
      out({ t: 'log', msg: `${diag} · gravando` });
      const t = await gravar();
      for (const it of feitos) res[it.key] = { st: 'Ajustado', msg: `Inserido item ${it.item} · ${it.codigo} · ${qtdSap(it.qtd)} · ${up(it.centro)} ${up(it.deposito || '')} ${up(it.lote || '')}${t ? ' · SAP: ' + t.slice(0, 100) : ''}` };
      return null;
    } catch (e) {
      if (String(e.message) === 'parado') throw e;
      try { await sairSemGravar(); } catch (_) {}
      const disse = novas(mIni);
      if (!e.teste && /gravad/i.test(disse) && !/não.{0,20}gravad/i.test(disse)) { for (const it of feitos) res[it.key] = { st: 'Ajustado', msg: 'Inserido · SAP: dados gravados' }; return null; }
      if (e.teste) { for (const it of its) res[it.key] = { st: 'Teste', msg: `${feitos.length} de ${its.length} linhas inseridas no teste (não gravou)` }; return null; }
      const st = e.st || classificar(e.message), msg = String(e.message || e).slice(0, 400) + ' · saiu sem gravar';
      if (atual) { res[atual.key] = { st, msg }; return atual.key; } // material com erro: refaz o diagrama sem ele
      for (const it of its) res[it.key] = { st, msg }; return null;
    }
  }
  async function procInserirTodos(diag, its, dry, res) {
    let resto = its.slice();
    for (let tent = 0; tent < its.length + 1 && resto.length; tent++) {
      const ruim = await procInserir(diag, resto, dry, res);
      if (!ruim) return;
      resto = resto.filter((x) => x.key !== ruim && !(res[x.key] && res[x.key].st === 'Ajustado'));
      for (const x of resto) delete res[x.key];
      if (resto.length) out({ t: 'log', msg: `${diag} · refazendo sem o material com erro (${resto.length} restante${resto.length === 1 ? '' : 's'})` });
    }
  }


  let rodando = false;
  async function go(run) {
    if (rodando) return; rodando = true; parar = false;
    try {
      await calmo();
      if (!/webgui/i.test(location.pathname) || !(porTitulo(/^Abrir$/) || noProjeto())) {
        if (!/CJ20N/i.test(location.search)) { location.href = location.origin + '/sap/bc/gui/sap/its/webgui?~transaction=CJ20N&sap-client=300&sap-language=PT'; return; }
      }
      const grupos = {}; for (const it of run.itens || []) if (!(run.feitos || {})[it.key]) (grupos[it.diagrama] || (grupos[it.diagrama] = [])).push(it);
      for (const [diag, its] of Object.entries(grupos)) {
        if (parar) break;
        out({ t: 'log', jobId: run.id, key: its[0].key, msg: 'processando' });
        const res = {};
        estourou = false; const relogio = setTimeout(() => { estourou = true; }, 12 * 60 * 1000);
        try { if (run.modo === 'inserir') await procInserirTodos(diag, its, !!run.dry, res); else await procDiagTodos(diag, its, !!run.dry, res); }
        catch (e) { if (String(e.message) === 'parado') break; for (const it of its) if (!res[it.key]) res[it.key] = { st: e.st || 'Erro no SAP', msg: String(e.message || e) }; try { await sairSemGravar(); } catch (_) {} }
        finally { clearTimeout(relogio); estourou = false; }
        for (const it of its) {
          const r = res[it.key] || { st: 'Erro no SAP', msg: 'Sem resultado' };
          out({ t: 'res', jobId: run.id, key: it.key, nota: it.diagrama, at: new Date().toISOString(), dry: !!run.dry, r: r.st, ...r });
          (run.feitos || (run.feitos = {}))[it.key] = 1;
        }
        if (noProjeto()) { let ok = false; try { ok = await sairSemGravar(); } catch (_) {} if (!ok) { out({ t: 'log', jobId: run.id, msg: 'SAP preso na obra · recarregando a CJ20N sem gravar' }); await sleep(1500); location.href = location.origin + '/sap/bc/gui/sap/its/webgui?~transaction=CJ20N&sap-client=300&sap-language=PT'; return; } }
      }
      out({ t: 'done', jobId: run.id, status: parar ? 'cancelado' : 'concluido' });
    } finally { rodando = false; }
  }
  out({ t: 'pronto' });
})();
