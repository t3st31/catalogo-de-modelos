/* Catálogo Models.dev — contrato HTML opcional (carregar com <script defer src="app.js">):
 * #search (input de busca); #provider-filter (select); #uncensored-filter
 * (select: all, possible, unknown); #sort (select: name, input-asc,
 * input-desc, output-asc, output-desc, combined-asc, combined-desc); #results (container); #status (texto);
 * #result-count (texto); #reload (botão). Os elementos ausentes são ignorados.
 * O script preenche o seletor de provedores e cria os cards dentro de #results.
 * Classificação é apenas indício lexical, não garantia de comportamento.
 * Fonte: https://models.dev/api.json?type=all (provedores com campo models;
 * cada modelo pode conter cost.input/output/cache_read/cache_write e limit).
 */
(function (root) {
  'use strict';
  const API = 'https://models.dev/api.json?type=all';
  // Indícios no nome/ID, não uma verificação do comportamento ou da política do provedor.
  const HINT = /(?:^|[^a-z0-9])(uncensored|uncensured|unfiltered|unrestricted|de[-_ ]?censored|no[-_ ]?censor(?:ship)?|no[-_ ]?filter|no[-_ ]?refusal|abliterated|abliteration|dolphin|heretic)(?:$|[^a-z0-9])/i;
  const object = value => value && typeof value === 'object' && !Array.isArray(value);
  const text = value => typeof value === 'string' ? value : '';
  // A API atual fornece `doc` no provedor, não uma URL específica por modelo.
  function providerLink(value) {
    try {
      const url = new URL(text(value));
      if (url.protocol !== 'https:' || url.username || url.password) return null;
      return url.href;
    } catch (_) { return null; }
  }
  const price = value => typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
  const combined = model => model.input === null || model.output === null ? null : model.input + model.output;
  const fold = value => text(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  function normalize(data) {
    if (!object(data)) throw new Error('Formato de catálogo inválido.');
    const providers = [], models = [];
    for (const [key, provider] of Object.entries(data)) {
      if (!object(provider)) continue;
      const id = text(provider.id) || key, name = text(provider.name) || id;
      providers.push({ id, name });
      if (!object(provider.models)) continue;
      for (const [modelKey, raw] of Object.entries(provider.models)) {
        if (!object(raw)) continue;
        const modelId = text(raw.id) || modelKey, modelName = text(raw.name) || modelId;
        const cost = object(raw.cost) ? raw.cost : {};
        const match = (modelName + ' ' + modelId).match(HINT);
        models.push({ providerId: id, providerName: name, providerDoc: providerLink(provider.doc), id: modelId, name: modelName,
          description: text(raw.description), family: text(raw.family),
          canonicalId: text(raw.canonical_model_id),
          input: price(cost.input), output: price(cost.output),
          cacheRead: price(cost.cache_read), cacheWrite: price(cost.cache_write),
          context: object(raw.limit) && Number.isFinite(raw.limit.context) ? raw.limit.context : null,
          openWeights: raw.open_weights === true, reasoning: raw.reasoning === true,
          toolCall: raw.tool_call === true, status: text(raw.status), hasTiers: Array.isArray(cost.tiers) && cost.tiers.length > 0,
          uncensored: match ? 'possible' : 'unknown', uncensoredEvidence: match ? match[1] : '' });
      }
    }
    return { providers, models };
  }
  function select(models, filters = {}) {
    const query = fold(filters.query || '').trim();
    const words = query ? query.split(/\s+/) : [];
    const list = models.filter(m => {
      const haystack = fold([m.name, m.id, m.providerName, m.providerId, m.family, m.canonicalId].join(' '));
      return words.every(word => haystack.includes(word)) &&
        (!filters.provider || filters.provider === 'all' || m.providerId === filters.provider) &&
        (!filters.uncensored || filters.uncensored === 'all' || m.uncensored === filters.uncensored);
    });
    const sort = filters.sort || 'name';
    const field = sort.startsWith('input-') ? 'input' : sort.startsWith('output-') ? 'output' : sort.startsWith('combined-') ? 'combined' : null;
    const direction = sort.endsWith('-desc') ? -1 : 1;
    list.sort((a, b) => {
      if (field) {
        const aValue = field === 'combined' ? combined(a) : a[field];
        const bValue = field === 'combined' ? combined(b) : b[field];
        if (aValue === null && bValue !== null) return 1;
        if (bValue === null && aValue !== null) return -1;
        if (aValue !== null && bValue !== null && aValue !== bValue) return (aValue - bValue) * direction;
      }
      return a.name.localeCompare(b.name, 'pt-BR') || a.providerName.localeCompare(b.providerName, 'pt-BR') || a.id.localeCompare(b.id);
    });
    return list;
  }
  function start(doc, fetcher) {
    const get = id => doc.getElementById(id);
    const els = Object.fromEntries(['search','provider-filter','uncensored-filter','sort','results','status','result-count','reload'].map(id => [id, get(id)]));
    const pageSize = 12;
    let catalogue = {providers: [], models: []}, sequence = 0, page = 1;
    let hasCatalogue = false, catalogueUnavailable = false;
    let pagination, pageSummary, previousPage, nextPage, pageInput, goPage, pageError;
    if (els.results) {
      pagination = doc.createElement('nav');
      pagination.className = 'pagination';
      pagination.setAttribute('aria-label', 'Paginação dos modelos');
      pageSummary = doc.createElement('span');
      pageSummary.className = 'pagination-info';
      pageSummary.setAttribute('aria-live', 'polite');
      pageSummary.setAttribute('aria-atomic', 'true');
      previousPage = doc.createElement('button');
      previousPage.type = 'button'; previousPage.className = 'pagination-button pagination-previous'; previousPage.textContent = 'Anterior';
      nextPage = doc.createElement('button');
      nextPage.type = 'button'; nextPage.className = 'pagination-button pagination-next'; nextPage.textContent = 'Próxima';
      previousPage.addEventListener('click', () => { if (page > 1) { page--; render(); } });
      nextPage.addEventListener('click', () => { page++; render(); });
      const label = doc.createElement('label'); label.textContent = 'Ir para a página ';
      pageInput = doc.createElement('input');
      pageInput.type = 'number'; pageInput.min = '1'; pageInput.step = '1';
      pageInput.className = 'pagination-input pagination-jump-input';
      pageInput.setAttribute('aria-describedby', 'pagination-error');
      label.append(pageInput);
      goPage = doc.createElement('button');
      goPage.type = 'button'; goPage.className = 'pagination-button pagination-go pagination-jump-button'; goPage.textContent = 'Ir';
      pageError = doc.createElement('span'); pageError.id = 'pagination-error';
      pageError.setAttribute('aria-live', 'polite');
      const clearError = () => { pageError.textContent = ''; pageInput.removeAttribute('aria-invalid'); };
      const go = () => {
        if (pageInput.readOnly || goPage.disabled) return;
        const value = pageInput.value.trim(), target = Number(value), max = Number(pageInput.max);
        if (!value || !Number.isSafeInteger(target) || target < 1 || target > max) {
          pageInput.setAttribute('aria-invalid', 'true');
          pageError.textContent = 'Informe um número inteiro entre 1 e ' + max + '.';
          pageInput.focus(); return;
        }
        clearError(); page = target; render();
      };
      pageInput.addEventListener('input', clearError);
      pageInput.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); go(); } });
      goPage.addEventListener('click', go);
      const jump = doc.createElement('div'); jump.className = 'pagination-jump';
      jump.append(label, goPage, pageError);
      pagination.append(previousPage, pageSummary, nextPage, jump);
      els.results.after(pagination);
    }
    if (els.sort) {
      for (const [value, label] of [['combined-asc', 'Total entrada + saída: menor preço'], ['combined-desc', 'Total entrada + saída: maior preço']]) {
        if (!Array.from(els.sort.options).some(option => option.value === value)) {
          const option = doc.createElement('option'); option.value = value; option.textContent = label; els.sort.append(option);
        }
      }
    }
    const setStatus = value => { if (els.status) els.status.textContent = value; };
    function node(tag, value, className) {
      const element = doc.createElement(tag); if (className) element.className = className;
      element.textContent = value; return element;
    }
    function render() {
      const result = select(catalogue.models, {query: els.search?.value, provider: els['provider-filter']?.value,
        uncensored: els['uncensored-filter']?.value, sort: els.sort?.value});
      if (els['result-count']) els['result-count'].textContent = result.length.toLocaleString('pt-BR') + ' modelos';
      if (!els.results) return;
      const totalPages = Math.ceil(result.length / pageSize);
      page = Math.max(1, Math.min(page, totalPages || 1));
      const first = (page - 1) * pageSize;
      pageSummary.textContent = result.length
        ? 'Página ' + page + ' de ' + totalPages + ' · Modelos ' + (first + 1) + '–' + Math.min(first + pageSize, result.length) + ' de ' + result.length
        : catalogueUnavailable ? 'Catálogo indisponível.' : 'Nenhum modelo encontrado.';
      pageInput.max = String(totalPages || 1);
      pageInput.value = totalPages ? String(page) : '';
      pageInput.readOnly = !totalPages;
      pageInput.setAttribute('aria-disabled', String(!totalPages));
      pageInput.removeAttribute('aria-invalid'); pageError.textContent = '';
      if (!totalPages && doc.activeElement === goPage) pageInput.focus();
      goPage.disabled = !totalPages;
      const disablePrevious = page <= 1, disableNext = page >= totalPages;
      if (doc.activeElement === nextPage && disableNext && !disablePrevious) { previousPage.disabled = false; previousPage.focus(); }
      if (doc.activeElement === previousPage && disablePrevious && !disableNext) { nextPage.disabled = false; nextPage.focus(); }
      if ((doc.activeElement === previousPage && disablePrevious) || (doc.activeElement === nextPage && disableNext)) pageInput.focus();
      previousPage.disabled = disablePrevious;
      nextPage.disabled = disableNext;
      const fragment = doc.createDocumentFragment();
      const formatPrice = n => n === null ? 'Não informado' : '$' + n.toLocaleString('en-US', {maximumFractionDigits: 8});
      for (const m of result.slice(first, first + pageSize)) {
        const card = doc.createElement('article'); card.className = 'model-card';
        card.append(node('h3', m.name), node('p', m.providerName + ' · ' + m.id));
        card.append(node('p', 'Entrada: ' + formatPrice(m.input) + ' · Saída: ' + formatPrice(m.output) + ' / 1 milhão de tokens'));
        card.append(node('p', 'Total entrada + saída (1 milhão de tokens em cada): ' + formatPrice(combined(m))));
        if (m.status) card.append(node('p', 'Status informado: ' + m.status));
        if (m.hasTiers) card.append(node('p', 'Preço por faixas: o valor exibido é o preço-base.'));
        card.append(node('p', m.uncensored === 'possible'
          ? 'Possivelmente uncensored: indício no nome/ID (“' + m.uncensoredEvidence + '”); não é garantia.'
          : 'Sem indício no nome/ID; comportamento não verificado.'));
        if (m.description) card.append(node('p', m.description));
        const links = doc.createElement('div'); links.className = 'card-links';
        const addLink = (href, label) => { const link = node('a', label, 'card-link'); link.href = href; link.target = '_blank'; link.rel = 'noopener noreferrer'; links.append(link); };
        const parts = m.canonicalId.split('/');
        if (parts.length === 2 && parts.every(part => /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(part) && part !== '.' && part !== '..')) {
          addLink('https://models.dev/models/' + parts.map(encodeURIComponent).join('/'), 'Ver modelo no Models.dev ↗');
        }
        if (!links.childNodes.length) addLink('https://models.dev/models', 'Explorar catálogo de modelos ↗');
        if (m.providerDoc) addLink(m.providerDoc, 'Site ou documentação do provedor ↗');
        card.append(links);
        fragment.append(card);
      }
      if (!result.length) fragment.append(node('p', catalogueUnavailable ? 'Catálogo indisponível.' : 'Nenhum modelo encontrado.'));
      els.results.replaceChildren(fragment);
    }
    async function load() {
      const current = ++sequence; setStatus('Carregando catálogo…');
      if (els.reload) els.reload.disabled = true;
      try {
        const response = await fetcher(API, {headers: {Accept: 'application/json'}});
        if (!response.ok) throw new Error('HTTP ' + response.status);
        const next = normalize(await response.json());
        if (current !== sequence) return;
        catalogue = next; hasCatalogue = true; catalogueUnavailable = false;
        const metric = (id, value) => { const el = get(id); if (el) el.textContent = value; };
        metric('total-models', next.models.length.toLocaleString('pt-BR'));
        metric('total-providers', next.providers.length.toLocaleString('pt-BR'));
        metric('possible-uncensored-count', next.models.filter(m => m.uncensored === 'possible').length.toLocaleString('pt-BR'));
        metric('last-updated', new Date().toLocaleString('pt-BR', {dateStyle:'short', timeStyle:'short'}));
        const providerSelect = els['provider-filter'];
        if (providerSelect) {
          const previous = providerSelect.value, fragment = doc.createDocumentFragment();
          const option = (value, label) => { const el = node('option', label); el.value = value; return el; };
          fragment.append(option('all', 'Todos os provedores'));
          next.providers.sort((a,b) => a.name.localeCompare(b.name, 'pt-BR')).forEach(p => fragment.append(option(p.id, p.name)));
          providerSelect.replaceChildren(fragment);
          if (next.providers.some(p => p.id === previous)) providerSelect.value = previous;
        }
        render(); setStatus('Dados de models.dev carregados. Preços informados pela fonte; confirme condições e faixas no provedor.');
      } catch (error) {
        if (current !== sequence) return;
        setStatus('Não foi possível carregar o catálogo. Verifique conexão e CORS e tente novamente.');
        if (!hasCatalogue) { catalogueUnavailable = true; render(); }
      } finally { if (current === sequence && els.reload) els.reload.disabled = false; }
    }
    for (const id of ['search','provider-filter','uncensored-filter','sort']) {
      if (els[id]) els[id].addEventListener(id === 'search' ? 'input' : 'change', () => { page = 1; render(); });
    }
    if (els.reload) els.reload.addEventListener('click', load);
    render();
    load();
    return { load, render, getCatalogue: () => catalogue };
  }
  const api = { API, normalize, select, start };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (root) root.ModelsCatalog = api;
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => start(document, root.fetch.bind(root)), {once:true});
    else start(document, root.fetch.bind(root));
  }
})(typeof window !== 'undefined' ? window : globalThis);
