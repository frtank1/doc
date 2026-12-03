(function () {
  'use strict';

  const actions = {
    submit: ['Отправить на согласование', 'Отправлено на согласование'],
    approve: ['Согласовать', 'Согласование записано'],
    return: ['Вернуть на доработку', 'Возвращено на доработку'],
    reject: ['Отклонить', 'Документ отклонён'],
    sign: ['Подписать в демо', 'Демонстрационное подписание записано'],
    acknowledge: ['Ознакомиться', 'Ознакомление записано'],
    complete: ['Завершить исполнение', 'Исполнение завершено']
  };

  const ui = () => window.BuroUI;
  const model = () => window.BuroModel;
  const esc = value => ui().esc(String(value ?? ''));
  const root = () => document.getElementById('modal-body');
  const state = () => model().getState();

  function person(id) {
    return (model().people || state().people || []).find(item => item.id === id);
  }

  function getDoc(id) {
    return state().docs.find(item => item.id === id);
  }

  function list(name) {
    return model()[name] || state()[name] || {};
  }

  function unitName(id) {
    return state().units.find(item => item.id === id)?.name || id || 'Не указано';
  }

  function label(name, key) {
    return list(name)[key] || key || '—';
  }

  function formatDate(iso) {
    return iso ? ui().formatDate(iso) : '—';
  }

  function editable(doc) {
    return ['draft', 'returned'].includes(doc.stage) && state().actorId === doc.ownerId;
  }

  function stageTone(stage) {
    if (['draft', 'archived', 'cancelled'].includes(stage)) return 'neutral';
    if (['returned', 'rejected'].includes(stage)) return 'alert';
    if (['signed', 'completed', 'done', 'closed', 'approved'].includes(stage)) return 'done';
    return 'pending';
  }

  function paperText(text) {
    const paragraphs = String(text || '').trim().split(/\n\s*\n/).filter(Boolean);
    if (!paragraphs.length) return '<p class="bd-subtle">Текст документа ещё не заполнен.</p>';
    return paragraphs.map(paragraph => {
      const lines = paragraph.split(/\n/);
      if (lines.every(line => /^\s*[-•]\s+/.test(line))) {
        return '<ul>' + lines.map(line => '<li>' + esc(line.replace(/^\s*[-•]\s+/, '')) + '</li>').join('') + '</ul>';
      }
      return '<p>' + lines.map(esc).join('<br>') + '</p>';
    }).join('');
  }

  function meta(labelText, value) {
    return '<div><dt>' + esc(labelText) + '</dt><dd>' + esc(value) + '</dd></div>';
  }

  function renderPaper(doc) {
    const owner = person(doc.ownerId);
    const template = state().templates.find(item => item.id === doc.templateId);
    return '<article class="bd-paper">' +
      '<div class="bd-paper-meta"><span>' + esc(label('kinds', doc.kind)) + '</span><span>' + esc(doc.id) + '</span></div>' +
      '<h3>' + esc(doc.title) + '</h3><div class="bd-prose">' + paperText(doc.body) + '</div>' +
      '<dl class="bd-facts">' + meta('Автор', owner?.name || doc.ownerId) +
      meta('Подразделение', unitName(doc.unit)) + meta('Редакция', String(doc.version || 1)) +
      meta('Обновлён', formatDate(doc.updatedAt)) + (template ? meta('Шаблон', template.name) : '') +
      (doc.due ? meta('Контрольный срок', formatDate(doc.due)) : '') + '</dl></article>';
  }

  function dateAndTime(value) {
    const stamp = new Date(value);
    return value && Number.isFinite(stamp.valueOf()) ? stamp.toLocaleString('ru-RU', {
      year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
    }) : 'Дата не указана';
  }

  function renderHistory(doc) {
    const events = [...(doc.events || [])].reverse();
    events.sort((a, b) => String(b.at).localeCompare(String(a.at)));
    if (!events.length) return '<p class="bd-empty">У документа пока нет записанных действий.</p>';
    return '<ol class="bd-history">' + events.map(event => {
      const actor = person(event.actorId);
      return '<li><span class="bd-marker" aria-hidden="true"></span><div class="bd-log">' +
        '<div class="bd-log-meta"><span>' + esc(dateAndTime(event.at)) + '</span>' +
        (event.version ? '<span>Редакция ' + esc(event.version) + '</span>' : '') + '</div>' +
        '<strong>' + esc(event.text) + '</strong><p>' + esc(actor?.name || event.actorId || 'Система') + '</p>' +
        (event.comment ? '<blockquote>' + esc(event.comment) + '</blockquote>' : '') + '</div></li>';
    }).join('') + '</ol>';
  }

  function showError(message) {
    const output = root()?.querySelector('.bd-error');
    if (!output) return;
    output.hidden = false;
    output.textContent = message || 'Действие не выполнено. Проверьте данные и попробуйте ещё раз.';
    output.focus();
  }

  function buttons(doc) {
    const allowed = model().allowedActions(doc, state().actorId).filter(action => actions[action]);
    const result = allowed.map(action => {
      const secondary = ['return', 'reject'].includes(action);
      return '<button type="button" class="bd-button ' + (secondary ? 'bd-quiet' : 'bd-primary') +
        '" data-doc-action="' + esc(action) + '">' + actions[action][0] + '</button>';
    }).join('');
    return (editable(doc) ? '<button type="button" class="bd-button" data-doc-edit>Редактировать</button>' : '') + result;
  }

  function open(id, active = 'content', focusTab = false) {
    const doc = getDoc(id);
    if (!doc) { ui().toast('Документ недоступен'); return; }
    const current = person(model().assignee(doc));
    const history = active === 'history';
    const available = buttons(doc);
    const html = '<div class="bd-view"><div class="bd-overview">' +
      '<span class="bd-status bd-' + stageTone(doc.stage) + '"><i aria-hidden="true"></i>' +
      esc(label('stages', doc.stage)) + '</span>' +
      (current ? '<span class="bd-assigned">Сейчас у <strong>' + esc(current.name) + '</strong></span>' : '') + '</div>' +
      '<div class="bd-tabs" role="tablist" aria-label="Разделы документа">' +
      ['content', 'history'].map(key => '<button id="bd-tab-' + key + '" role="tab" type="button" aria-controls="bd-panel" ' +
        'aria-selected="' + (key === active) + '" tabindex="' + (key === active ? '0' : '-1') + '" data-bd-tab="' + key + '">' +
        (key === 'history' ? 'История <span>' + (doc.events || []).length + '</span>' : 'Документ') + '</button>').join('') +
      '</div><div id="bd-panel" role="tabpanel" aria-labelledby="bd-tab-' + active + '">' +
      (history ? renderHistory(doc) : renderPaper(doc)) + '</div>' +
      '<p class="bd-error" tabindex="-1" role="alert" hidden></p>' +
      (available ? '<div class="bd-actions">' + available + '</div>' : '') + '</div>';
    ui().modal('Карточка документа', html, {wide: true});
    root().querySelectorAll('[data-bd-tab]').forEach(tab => {
      tab.onclick = () => open(id, tab.dataset.bdTab, true);
      tab.onkeydown = event => {
        if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        const next = event.key === 'Home' ? 'content' : event.key === 'End' ? 'history' : history ? 'content' : 'history';
        open(id, next, true);
      };
    });
    if (focusTab) root().querySelector('[aria-selected="true"]').focus();
    const edit = root().querySelector('[data-doc-edit]');
    if (edit) edit.onclick = () => form(getDoc(id));
    root().querySelectorAll('[data-doc-action]').forEach(button => {
      button.onclick = () => runAction(id, button.dataset.docAction);
    });
  }

  function commit(id, action, comment) {
    try {
      model().transition(id, action, comment);
    } catch (error) {
      showError(error.message);
      return;
    }
    ui().refresh?.();
    open(id);
    ui().toast(actions[action][1]);
  }

  function runAction(id, action) {
    const doc = getDoc(id);
    if (!doc || !model().allowedActions(doc, state().actorId).includes(action)) {
      if (doc) open(id);
      ui().toast('Действие уже недоступно');
      return;
    }
    if (!['return', 'reject', 'sign'].includes(action)) { commit(id, action, ''); return; }
    const isSign = action === 'sign';
    const body = '<form class="bd-form"><div class="bd-context"><strong>' + esc(doc.title) + '</strong><span>' +
      esc(doc.id) + ' · Редакция ' + esc(doc.version || 1) + '</span></div>' +
      (isSign ? '<p class="bd-notice">Вы подтверждаете эту редакцию в демонстрационном режиме. Юридическая ЭЦП не создаётся.</p>' :
        '<label>Причина<textarea name="reason" rows="4" required placeholder="Что должен знать автор?"></textarea></label>') +
      '<p class="bd-error" role="alert" tabindex="-1" hidden></p><div class="bd-actions">' +
      '<button class="bd-button" data-back type="button">Назад</button><button class="bd-button bd-primary" type="submit">' +
      actions[action][0] + '</button></div></form>';
    ui().modal(actions[action][0], body);
    const element = root().querySelector('form');
    element.querySelector('[data-back]').onclick = () => open(id);
    element.onsubmit = event => {
      event.preventDefault();
      const reason = element.elements.reason?.value.trim() || '';
      if (!isSign && !reason) { showError('Укажите причину для автора.'); return; }
      commit(id, action, reason);
    };
  }

  function options(items, selected) {
    return items.map(([id, name]) => '<option value="' + esc(id) + '"' + (id === selected ? ' selected' : '') + '>' +
      esc(name) + '</option>').join('');
  }

  function form(doc, templateId) {
    if (doc && !editable(doc)) { open(doc.id); return; }
    const data = state();
    const actor = person(data.actorId);
    const template = data.templates.find(item => item.id === (doc?.templateId || templateId));
    const kind = doc?.kind || template?.kind || Object.keys(list('kinds'))[0];
    const unit = doc?.unit || actor?.unit || data.units[0]?.id;
    const body = '<form class="bd-form">' +
      (template ? '<div class="bd-context"><span>Шаблон</span><strong>' + esc(template.name) + '</strong></div>' : '') +
      '<label>Название документа<input name="title" type="text" required autocomplete="off" value="' +
      esc(doc?.title ?? template?.name ?? '') + '" placeholder="Например, заявка на закупку ноутбука"></label>' +
      '<div class="bd-columns"><label>Вид документа<select name="kind" required>' +
      options(Object.entries(list('kinds')), kind) + '</select></label>' +
      '<label>Подразделение<select name="unit" required>' + options(data.units.map(item => [item.id, item.name]), unit) +
      '</select></label></div><label>Содержание<textarea name="body" rows="8" required placeholder="Введите текст документа">' +
      esc(doc?.body ?? template?.body ?? '') + '</textarea></label>' +
      '<p class="bd-error" role="alert" tabindex="-1" hidden></p><div class="bd-actions">' +
      '<button type="button" class="bd-button" data-cancel>Отмена</button><button type="submit" class="bd-button bd-primary">' +
      (doc ? 'Сохранить изменения' : 'Создать черновик') + '</button></div></form>';
    ui().modal(doc ? 'Редактировать документ' : 'Новый документ', body, {wide: true});
    const element = root().querySelector('form');
    element.querySelector('[data-cancel]').onclick = () => { if (doc) open(doc.id); else ui().close(); };
    element.onsubmit = event => {
      event.preventDefault();
      const title = element.elements.title.value.trim();
      const text = element.elements.body.value.trim();
      if (!title || !text) { showError('Заполните название и содержание документа.'); return; }
      if (doc && (!editable(getDoc(doc.id) || {}) || getDoc(doc.id)?.version !== doc.version)) {
        showError('Документ изменился. Откройте его заново перед редактированием.');
        return;
      }
      const input = {title, body: text, kind: element.elements.kind.value, unit: element.elements.unit.value};
      if (doc) input.id = doc.id;
      if (template) input.templateId = template.id;
      let saved;
      try {
        saved = model().saveDoc(input);
      } catch (error) {
        showError(error.message);
        return;
      }
      ui().refresh?.();
      open(saved.id);
      ui().toast(doc ? 'Изменения сохранены' : 'Черновик создан');
    };
  }

  window.BuroDocs = {open, create: templateId => form(null, templateId)};
})();
