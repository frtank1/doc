(() => {
  'use strict';

  const model = () => window.BuroModel;
  const ui = () => window.BuroUI;
  const esc = value => ui().esc(String(value ?? ''));
  const icon = (name, size = 18) => ui().icon(name, size);
  const state = () => model().getState();
  const kindEntries = () => Object.entries(model().kinds || {});
  const kindLabel = key => {
    const value = model().kinds[key];
    return typeof value === 'string' ? value : (value?.label || value?.name || key || 'Документ');
  };
  const kindOptions = selected => kindEntries().map(([key]) =>
    `<option value="${esc(key)}"${key === selected ? ' selected' : ''}>${esc(kindLabel(key))}</option>`
  ).join('');
  const matches = (a, b) => String(a) === String(b);
  const getTemplate = id => state().templates.find(item => matches(item.id, id));
  const normalize = value => String(value || '').toLocaleLowerCase('ru').replace(/ё/g, 'е').trim();

  function button(style, action, label, glyph = '', extras = '') {
    return `<button type="button" class="bw-btn ${style}" data-action="${action}" ${extras}>${glyph ? icon(glyph, 16) : ''}<span>${esc(label)}</span></button>`;
  }

  function header(title, subtitle, buttons) {
    return `<header class="bw-header"><div><h1>${esc(title)}</h1><p>${esc(subtitle)}</p></div><div class="bw-actions">${buttons}</div></header>`;
  }

  function showError(form, error) {
    const slot = form.querySelector('.bw-error');
    slot.textContent = typeof error === 'string' ? error : (error?.message || 'Не удалось сохранить изменения.');
    slot.hidden = false;
  }

  function renderTemplates(host, filters = {query: '', kind: ''}) {
    host.classList.add('bw-workspace');
    host.innerHTML = header('Шаблоны', 'Формы, по которым команда создаёт документы.',
      button('bw-secondary', 'generate', 'По описанию', 'sparkles') +
      button('bw-primary', 'new-template', 'Новый шаблон', 'plus')) +
      `<section aria-label="Каталог шаблонов"><div class="bw-toolbar">
      <label class="bw-search">${icon('search', 17)}<input type="search" placeholder="Найти шаблон" aria-label="Найти шаблон" value="${esc(filters.query)}"></label>
      <select class="bw-select" aria-label="Фильтр по виду документа"><option value="">Все виды</option>${kindOptions(filters.kind)}</select>
      </div><div class="bw-templates"></div></section>`;
    const grid = host.querySelector('.bw-templates');
    const search = host.querySelector('input[type="search"]');
    const category = host.querySelector('.bw-select');
    function updateGrid() {
      filters.query = search.value;
      filters.kind = category.value;
      const query = normalize(filters.query);
      const rows = state().templates.filter(item => (!filters.kind || matches(item.kind, filters.kind)) &&
        (!query || normalize([item.name, kindLabel(item.kind), item.body].join(' ')).includes(query)));
      grid.innerHTML = rows.length ? rows.map(template => {
        const text = String(template.body || '').replace(/\s+/g, ' ').trim();
        const index = kindEntries().findIndex(([key]) => matches(key, template.kind));
        return `<article class="bw-card bw-tone-${Math.max(0, index) % 3}">
          <div class="bw-card-meta"><span class="bw-file-icon">${icon('file-text', 23)}</span><span class="bw-type">${esc(kindLabel(template.kind))}</span></div>
          <h2>${esc(template.name)}</h2><p>${esc(text)}</p>
          <div class="bw-card-actions">${button('bw-link', 'inspect', 'Посмотреть', '', `data-id="${esc(template.id)}"`)}${button('bw-use', 'use', 'Создать документ', '', `data-id="${esc(template.id)}"`)}</div>
        </article>`;
      }).join('') : `<div class="bw-empty"><h2>${state().templates.length ? 'Шаблоны не найдены' : 'Шаблонов пока нет'}</h2><p>${state().templates.length ? 'Измени запрос или выбери другой вид документа.' : 'Создай первую форму для команды.'}</p></div>`;
    }
    updateGrid();
    search.addEventListener('input', updateGrid);
    category.addEventListener('change', updateGrid);
    host.querySelector('[data-action="new-template"]').onclick = () => templateForm(host);
    host.querySelector('[data-action="generate"]').onclick = () => generatorForm(host);
    grid.onclick = event => {
      const trigger = event.target.closest('[data-action]');
      if (!trigger) return;
      const row = getTemplate(trigger.dataset.id);
      if (!row) return;
      if (trigger.dataset.action === 'use') window.BuroDocs.create(row.id);
      else previewTemplate(row);
    };
  }

  function previewTemplate(template) {
    ui().modal('Просмотр шаблона', `<div class="bw-preview"><div class="bw-type">${esc(kindLabel(template.kind))}</div>
      <h2>${esc(template.name)}</h2><div class="bw-preview-body">${esc(template.body)}</div></div>
      <div class="bw-form-actions">${button('bw-secondary', 'close', 'Закрыть')}${button('bw-primary', 'use', 'Создать документ', 'plus')}</div>`);
    const body = document.getElementById('modal-body');
    body.querySelector('[data-action="close"]').onclick = () => ui().close();
    body.querySelector('[data-action="use"]').onclick = () => {
      ui().close();
      window.BuroDocs.create(template.id);
    };
  }

  function templateForm(host, draft) {
    ui().modal(draft ? 'Проверить черновик' : 'Новый шаблон', `<form class="bw-form" id="bw-template-form">
      <label>Название<input name="name" maxlength="140" required placeholder="Например, заявка на закупку" value="${esc(draft?.name || '')}"></label>
      <label>Вид документа<select name="kind" required>${kindOptions(draft?.kind)}</select></label>
      <label>Текст шаблона<textarea name="body" rows="9" required placeholder="Текст и поля для заполнения">${esc(draft?.body || '')}</textarea></label>
      <p class="bw-error" role="alert" hidden></p>
      <div class="bw-form-actions">${button('bw-secondary', 'back', draft ? 'К описанию' : 'Отмена')}<button type="submit" class="bw-btn bw-primary">Сохранить шаблон</button></div>
      </form>`);
    const form = document.getElementById('bw-template-form');
    form.querySelector('[data-action="back"]').onclick = () => draft ? generatorForm(host, draft.request) : ui().close();
    form.onsubmit = event => {
      event.preventDefault();
      const fields = new FormData(form);
      const data = {name: fields.get('name').trim(), kind: fields.get('kind'), body: fields.get('body').trim()};
      if (!data.name || !data.body || !kindEntries().some(([key]) => key === data.kind)) return showError(form, 'Заполни название, вид и текст шаблона.');
      try {
        model().createTemplate(data);
        ui().close();
        renderTemplates(host);
        ui().toast('Шаблон сохранён');
      } catch (error) {
        showError(form, error);
      }
    };
  }

  function draftFrom(request, requestedKind) {
    const q = normalize(request);
    const patterns = [
      [/закуп|ноутбук|оборудован|поставк/, 'Заявка на закупку', ['Предмет закупки', 'Количество', 'Бюджет', 'Обоснование']],
      [/отпуск|отгул/, 'Заявление на отпуск', ['Работник', 'Период', 'Дата выхода', 'Замещение']],
      [/договор|контрагент/, 'Согласование договора', ['Контрагент', 'Предмет договора', 'Сумма и валюта', 'Срок действия']],
      [/командиров/, 'Заявка на командировку', ['Цель поездки', 'Маршрут', 'Период', 'Смета']],
      [/приказ|распоряжен/, 'Проект приказа', ['Основание', 'Распоряжение', 'Ответственные', 'Срок исполнения']],
      [/акт|приемк/, 'Акт приёмки', ['Основание', 'Участники', 'Результат', 'Замечания']],
      [/письмо|письма|ответ/, 'Проект письма', ['Адресат', 'Тема', 'Содержание обращения', 'Приложения']]
    ];
    const match = patterns.find(([pattern]) => pattern.test(q));
    const name = match?.[1] || kindLabel(requestedKind);
    const rows = match?.[2] || ['Инициатор', 'Предмет', 'Ожидаемый результат'];
    const extra = [];
    if (/бюджет|сумм|стоимост/.test(q) && !rows.some(field => /[Бб]юджет|[Сс]умма/.test(field))) extra.push('Бюджет');
    if (/соглас|руководител/.test(q)) extra.push('Согласующие');
    if (/департамент|отдел|подразделен/.test(q)) extra.push('Подразделение');
    if (/вложен|приложен/.test(q) && !rows.includes('Приложения')) extra.push('Приложения');
    return {name, kind: requestedKind, request, body: [name, '', ...[...rows, ...extra].map(field => field + ': __________________'), '', 'Требования к оформлению', request].join('\n')};
  }

  function generatorForm(host, previous = '') {
    ui().modal('Шаблон по описанию', `<form class="bw-form" id="bw-generator-form">
      <div class="bw-local"><span class="bw-local-icon">${icon('sparkles', 18)}</span><div><b>Локальный генератор · демо</b><p>Собирает черновик по ключевым словам в браузере. ИИ-модель не подключена.</p></div></div>
      <label>Вид документа<select name="kind" required>${kindOptions()}</select></label>
      <label>Какой документ нужен?<textarea name="request" rows="5" maxlength="2000" required placeholder="Заявка на ноутбук для отдела. Укажи модель, бюджет и согласующего руководителя.">${esc(previous)}</textarea></label>
      <p class="bw-error" role="alert" hidden></p>
      <div class="bw-form-actions">${button('bw-secondary', 'cancel', 'Отмена')}<button type="submit" class="bw-btn bw-primary">Составить черновик</button></div></form>`);
    const form = document.getElementById('bw-generator-form');
    form.querySelector('[data-action="cancel"]').onclick = () => ui().close();
    form.onsubmit = event => {
      event.preventDefault();
      const fields = new FormData(form);
      const req = fields.get('request').trim();
      if (!req) return showError(form, 'Добавь описание документа.');
      templateForm(host, draftFrom(req, fields.get('kind')));
    };
  }

  function unitForm(host, selectedId) {
    const units = state().units;
    const makePath = unit => {
      const path = [unit.name];
      const seen = new Set([unit.id]);
      for (let parent = unit.parentId; parent && !seen.has(parent);) {
        const item = units.find(row => matches(row.id, parent));
        if (!item) break;
        path.unshift(item.name);
        seen.add(parent);
        parent = item.parentId;
      }
      return path.join(' / ');
    };
    ui().modal('Добавить подразделение', `<form class="bw-form" id="bw-unit-form">
      <label>Название<input name="name" required maxlength="100" placeholder="Например, отдел закупок"></label>
      <label>Родительское подразделение<select name="parent"><option value="">Верхний уровень</option>${units.map(unit =>
        `<option value="${esc(unit.id)}"${matches(unit.id, selectedId) ? ' selected' : ''}>${esc(makePath(unit))}</option>`).join('')}</select></label>
      <p class="bw-error" role="alert" hidden></p><div class="bw-form-actions">${button('bw-secondary', 'cancel', 'Отмена')}<button type="submit" class="bw-btn bw-primary">Добавить</button></div></form>`);
    const form = document.getElementById('bw-unit-form');
    form.querySelector('[data-action="cancel"]').onclick = () => ui().close();
    form.onsubmit = event => {
      event.preventDefault();
      const fields = new FormData(form);
      const name = fields.get('name').trim();
      const parentId = fields.get('parent') || null;
      if (!name) return showError(form, 'Введи название подразделения.');
      try {
        const added = model().addUnit({name, parentId});
        ui().close();
        renderOrg(host, added.id);
        ui().toast('Подразделение добавлено');
      } catch (error) {
        showError(form, error);
      }
    };
  }

  function renderOrg(host, selectedId) {
    const {units, actorId} = state();
    const people = model().people;
    const canAdd = actorId === 'manager';
    const roots = units.filter(unit => !unit.parentId);
    const selected = units.find(unit => matches(unit.id, selectedId)) || roots[0] || units[0];
    const childrenOf = id => units.filter(unit => matches(unit.parentId, id));
    const membership = id => people.filter(person => matches(person.unit, id));
    const parent = selected && units.find(unit => matches(unit.id, selected.parentId));
    const ancestors = new Set();
    function tree(unit) {
      if (ancestors.has(unit.id)) return '';
      ancestors.add(unit.id);
      const children = childrenOf(unit.id);
      const row = `<li><button class="bw-tree-item${matches(unit.id, selected.id) ? ' is-selected' : ''}" data-unit="${esc(unit.id)}" type="button" aria-pressed="${matches(unit.id, selected.id)}">
        ${icon(unit.parentId ? 'folder' : 'building', 18)}<span>${esc(unit.name)}</span></button>
        ${children.length ? `<ul>${children.map(tree).join('')}</ul>` : ''}</li>`;
      ancestors.delete(unit.id);
      return row;
    }
    const children = selected ? childrenOf(selected.id) : [];
    const members = selected ? membership(selected.id) : [];
    host.classList.add('bw-workspace');
    host.innerHTML = header('Оргструктура', 'Подразделения, сотрудники и связи подчинения.',
      canAdd ? button('bw-primary', 'add-unit', 'Добавить подразделение', 'plus') : '') +
      (selected ? `<div class="bw-org">
        <section class="bw-tree-panel"><h2>Дерево подразделений</h2>
          <nav aria-label="Подразделения организации"><ul class="bw-tree">${roots.map(tree).join('')}</ul></nav></section>
        <section class="bw-detail" aria-label="Карточка подразделения"><div class="bw-detail-head">
          <span class="bw-unit-icon">${icon('building', 24)}</span><div><p>${parent ? esc(parent.name) : 'Верхний уровень'}</p><h2>${esc(selected.name)}</h2></div></div>
          <h3>Подчинённые подразделения <span>${children.length}</span></h3>
          ${children.length ? `<div class="bw-child-list">${children.map(unit => `<button type="button" data-unit="${esc(unit.id)}">${esc(unit.name)}${icon('chevron-right', 15)}</button>`).join('')}</div>` : '<p class="bw-muted">Вложенных подразделений пока нет.</p>'}
          <h3>Сотрудники <span>${members.length}</span></h3>${members.length ? `<ul class="bw-members">${members.map(person => `<li><span class="bw-avatar">${esc(person.initials)}</span><div><b>${esc(person.name)}</b><small>${esc(person.role)}</small></div></li>`).join('')}</ul>` : '<p class="bw-muted">Сотрудники в этом подразделении не назначены.</p>'}
        </section></div>` : '<div class="bw-empty"><h2>Подразделений пока нет</h2></div>');
    host.querySelector('[data-action="add-unit"]')?.addEventListener('click', () => unitForm(host, selected?.id));
    host.querySelectorAll('[data-unit]').forEach(item => item.addEventListener('click', () => {
      renderOrg(host, item.dataset.unit);
      const active = host.querySelector('.bw-tree-item.is-selected');
      if (active) active.focus({preventScroll: true});
    }));
  }

  window.BuroWorkspace = Object.freeze({
    render(view, host) {
      if (view === 'templates') renderTemplates(host);
      else if (view === 'org') renderOrg(host);
    }
  });
})();
