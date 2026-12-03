(() => {
  'use strict';

  const storageKey = 'buro-docs.model.v1';
  const stages = Object.freeze({
    draft: 'Черновик', review: 'На согласовании', returned: 'На доработке',
    sign: 'На подписании', active: 'На исполнении', done: 'Завершён', rejected: 'Отклонён'
  });
  const kinds = Object.freeze({
    policy: 'Политика', contract: 'Договор', request: 'Заявка', letter: 'Письмо'
  });
  const actorIds = Object.freeze(['manager', 'author', 'signer', 'receiver']);
  const people = Object.freeze([
    { id: 'manager', name: 'Алия Нурова', initials: 'АН', role: 'Руководитель', unit: 'management' },
    { id: 'author', name: 'Данияр Асанов', initials: 'ДА', role: 'Специалист', unit: 'operations' },
    { id: 'signer', name: 'Марат Омаров', initials: 'МО', role: 'Директор', unit: 'management' },
    { id: 'receiver', name: 'Дана Сарсенова', initials: 'ДС', role: 'Получатель', unit: 'branch' }
  ].map(person => Object.freeze(person)));
  const initialUnits = [
    { id: 'company', name: 'Центральный офис', parentId: null },
    { id: 'management', name: 'Руководство', parentId: 'company' },
    { id: 'security', name: 'Информационная безопасность', parentId: 'company' },
    { id: 'legal', name: 'Юридический отдел', parentId: 'company' },
    { id: 'finance', name: 'Финансовый департамент', parentId: 'company' },
    { id: 'branch', name: 'Алматинский филиал', parentId: 'company' },
    { id: 'operations', name: 'Отдел эксплуатации', parentId: 'branch' }
  ];
  const initialTemplates = [
    { id: 'tpl-policy', name: 'Внутренняя политика', kind: 'policy',
      body: 'Цель и область действия\n\nОпишите, на какие подразделения распространяются правила.\n\nТребования\n\nУкажите обязательные действия и ответственных.\n\nПорядок пересмотра\n\nУкажите владельца и срок очередного пересмотра.' },
    { id: 'tpl-contract', name: 'Договор оказания услуг', kind: 'contract',
      body: 'Стороны и предмет договора\n\nУкажите заказчика, поставщика и состав услуг.\n\nСрок и стоимость\n\nУкажите сроки, цену и порядок оплаты.\n\nПриёмка\n\nОпишите, как стороны подтверждают результат.' },
    { id: 'tpl-request', name: 'Заявка на закупку', kind: 'request',
      body: 'Потребность\n\nЧто требуется подразделению и для какой задачи?\n\nКоличество и сумма\n\nУкажите количество, ориентировочную стоимость и источник бюджета.\n\nСрок поставки\n\nУкажите желаемую дату.' },
    { id: 'tpl-letter', name: 'Служебное письмо', kind: 'letter',
      body: 'Адресат\n\nУкажите организацию и контактное лицо.\n\nТема обращения\n\nОпишите вопрос и ожидаемое действие.\n\nОтвет\n\nУкажите срок и канал для ответа.' }
  ];
  const prefixes = { policy: 'ПБ', contract: 'Д', request: 'З', letter: 'ИСХ' };
  const copy = value => JSON.parse(JSON.stringify(value));
  const now = () => new Date().toISOString();
  function isoDay(offset) {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'),
      String(date.getDate()).padStart(2, '0')].join('-');
  }
  function requireText(value, message) {
    const result = typeof value === 'string' ? value.trim() : '';
    if (!result) throw new Error(message);
    return result;
  }
  function checkKind(kind) {
    if (!Object.hasOwn(kinds, kind)) throw new Error('Выберите вид документа.');
  }
  function currentReceipts(doc, field) {
    return (doc[field] || []).filter(receipt => receipt.docId === doc.id && receipt.version === doc.version);
  }
  function assignee(doc) {
    switch (doc.stage) {
      case 'draft':
      case 'returned':
        return doc.ownerId;
      case 'review':
        return doc.ownerId === 'manager' ? 'signer' : 'manager';
      case 'sign':
        return doc.kind === 'contract' && currentReceipts(doc, 'signatures').some(r => r.actorId === 'signer')
          ? 'receiver' : 'signer';
      case 'active':
        if (['policy', 'letter'].includes(doc.kind) && !currentReceipts(doc, 'acknowledgments').length) {
          return 'receiver';
        }
        return doc.ownerId;
      default:
        return null;
    }
  }
  function allowedActions(doc, actorId) {
    if (!actorIds.includes(actorId) || assignee(doc) !== actorId) return [];
    switch (doc.stage) {
      case 'draft':
      case 'returned': return ['submit'];
      case 'review': return ['approve', 'return', 'reject'];
      case 'sign': return ['sign'];
      case 'active':
        return ['policy', 'letter'].includes(doc.kind) && !currentReceipts(doc, 'acknowledgments').length
          ? ['acknowledge'] : ['complete'];
      default: return [];
    }
  }
  function event(doc, actorId, text, at) {
    doc.events.push({ at, actorId, text, version: doc.version });
    doc.updatedAt = at;
  }
  function receipt(doc, actorId, at) {
    return { docId: doc.id, version: doc.version, actorId, at, simulated: true };
  }
  function applyAction(doc, action, actorId, comment, at) {
    if (!allowedActions(doc, actorId).includes(action)) {
      throw new Error('У текущего участника нет такого действия на этом этапе.');
    }
    let description;
    switch (action) {
      case 'submit':
        if (!doc.body.trim()) throw new Error('Добавьте текст документа перед отправкой.');
        doc.stage = 'review';
        description = 'Документ отправлен на согласование';
        break;
      case 'approve':
        doc.stage = doc.kind === 'request' ? 'active' : 'sign';
        description = 'Редакция согласована';
        break;
      case 'return':
        doc.stage = 'returned';
        description = 'Документ возвращён на доработку';
        break;
      case 'reject':
        doc.stage = 'rejected';
        description = 'Документ отклонён';
        break;
      case 'sign':
        doc.signatures.push(receipt(doc, actorId, at));
        doc.stage = doc.kind === 'contract' && actorId === 'signer' ? 'sign' : 'active';
        description = doc.kind === 'contract' && actorId === 'receiver'
          ? 'Поставщик подписал договор. Обе учебные подписи получены'
          : 'Сохранена учебная подпись редакции';
        break;
      case 'acknowledge':
        doc.acknowledgments.push(receipt(doc, actorId, at));
        description = doc.kind === 'policy' ? 'Получатель подтвердил ознакомление' : 'Адресат подтвердил получение';
        break;
      case 'complete':
        doc.stage = 'done';
        description = 'Исполнение завершено';
        break;
    }
    event(doc, actorId, comment ? description + '. ' + comment : description, at);
    return doc;
  }
  function seed() {
    // The last column replays each document's actual path, including receipts.
    const rows = [
      ['ПБ-014', 'Политика информационной безопасности', 'policy', 'security', 2, -1,
        'Политика устанавливает порядок предоставления доступа к системам компании. Владелец ресурса согласует объём прав, служба ИБ рассматривает исключения. Руководители знакомят сотрудников с утверждённой редакцией.', ['submit']],
      ['Д-142', 'Договор на обслуживание оборудования', 'contract', 'legal', 3, 2,
        'Заказчик и поставщик согласуют обслуживание оборудования Алматинского филиала. Объём работ определяется приложением. После приёмки стороны оформляют акт.', ['submit']],
      ['З-087', 'Заявка на закупку ноутбуков', 'request', 'operations', 1, 1,
        'Отдел эксплуатации запрашивает три ноутбука для новых рабочих мест. Закупка предусмотрена квартальным бюджетом филиала.', ['submit']],
      ['Д-139', 'Договор аренды склада', 'contract', 'legal', 2, 3,
        'Стороны согласовали передачу складского помещения и график расчётов. При передаче объекта оформляется отдельный акт.', ['submit', 'approve', 'sign']],
      ['ИСХ-061', 'Письмо о сроках поставки', 'letter', 'operations', 1, 1,
        'Просим подтвердить дату поставки комплектующих для ремонта оборудования.', ['submit', 'approve']],
      ['ПБ-012', 'Порядок доступа в серверную', 'policy', 'security', 1, 4,
        'Для доступа в серверную сотрудник указывает цель и период посещения. Руководитель подразделения подтверждает заявку.', ['submit', 'approve', 'sign']],
      ['З-084', 'Заявка на оплату услуг связи', 'request', 'finance', 1, 2,
        'Оплатить услуги связи для филиала за отчётный период. Документы поставщика переданы в бухгалтерию.', ['submit', 'approve']],
      ['Д-136', 'Соглашение о проектных работах', 'contract', 'legal', 1, 5,
        'Разработка проектной документации включает обследование площадки и подготовку сметы. Требуется уточнить график платежей.', ['submit', 'return']],
      ['З-083', 'Заявка на ремонт принтера', 'request', 'operations', 1, 6,
        'Принтер в кабинете 214 требует диагностики механизма подачи бумаги.', []],
      ['ИСХ-058', 'Ответ на запрос филиала', 'letter', 'management', 1, null,
        'Направляем филиалу согласованный перечень ответственных за инвентаризацию.', ['submit', 'approve', 'sign', 'acknowledge', 'complete']],
      ['З-079', 'Заявка на выдачу оборудования', 'request', 'operations', 1, null,
        'Передать комплект оборудования сотруднику под расписку. Инвентарный номер внесён в акт выдачи.', ['submit', 'approve', 'complete']]
    ];
    const docs = rows.map(([id, title, kind, unit, version, days, body, steps], index) => {
      const doc = { id, title, kind, unit, version, body, ownerId: 'author', stage: 'draft',
        due: days === null ? '' : isoDay(days), updatedAt: '', events: [], signatures: [], acknowledgments: [],
        templateId: 'tpl-' + kind };
      const finalTime = Date.now() - (index + 1) * 3600000;
      event(doc, 'author', 'Подготовлена редакция документа', new Date(finalTime - steps.length * 3600000).toISOString());
      steps.forEach((action, pos) => {
        const at = new Date(finalTime - (steps.length - pos - 1) * 3600000).toISOString();
        applyAction(doc, action, assignee(doc), action === 'return' ? 'Уточните график платежей.' : '', at);
      });
      return doc;
    });
    return { docs, actorId: 'manager', units: copy(initialUnits), templates: copy(initialTemplates), readBy: {} };
  }
  function readStorage() {
    try {
      const stored = JSON.parse(globalThis.localStorage.getItem(storageKey));
      if (stored && [stored.docs, stored.units, stored.templates].every(Array.isArray) && actorIds.includes(stored.actorId)) {
        return stored;
      }
    } catch { /* A private browser session can still run the demo in memory. */ }
    return null;
  }
  let state = readStorage() || seed();
  function announce() {
    if (typeof globalThis.dispatchEvent === 'function') globalThis.dispatchEvent(new Event('buro:change'));
  }
  function persist() {
    try { globalThis.localStorage.setItem(storageKey, JSON.stringify(state)); }
    catch { /* Continue using this session's in-memory state. */ }
    announce();
  }
  globalThis.addEventListener?.('storage', e => {
    if (e.key !== storageKey) return;
    const fresh = readStorage();
    if (fresh) { state = fresh; announce(); }
  });
  function getState() {
    return copy({ docs: state.docs, actorId: state.actorId, lastReadAt: state.readBy?.[state.actorId] || '',
      units: state.units, templates: state.templates });
  }
  function setActor(id) {
    if (!actorIds.includes(id)) throw new Error('Участник не найден.');
    state.actorId = id;
    persist();
    return copy(people.find(person => person.id === id));
  }
  function findDoc(id) {
    const doc = state.docs.find(item => item.id === id);
    if (!doc) throw new Error('Документ не найден.');
    return doc;
  }
  function nextDocId(kind) {
    const prefix = prefixes[kind] + '-';
    const numbers = state.docs.filter(d => d.id.startsWith(prefix)).map(d => Number(d.id.slice(prefix.length)) || 0);
    return prefix + String(Math.max(0, ...numbers) + 1).padStart(3, '0');
  }
  function saveDoc(input) {
    if (!input || typeof input !== 'object') throw new Error('Заполните карточку документа.');
    const original = input.id ? findDoc(input.id) : null;
    if (original && (original.ownerId !== state.actorId || !['draft', 'returned'].includes(original.stage))) {
      throw new Error('Изменить документ может автор черновика или возвращённой редакции.');
    }
    const data = { ...original, ...input };
    const title = requireText(data.title, 'Введите название документа.');
    checkKind(data.kind);
    if (original && original.kind !== data.kind) throw new Error('Вид созданного документа уже зафиксирован.');
    if (!state.units.some(unit => unit.id === data.unit)) throw new Error('Выберите подразделение.');
    if (data.templateId && !state.templates.some(t => t.id === data.templateId && t.kind === data.kind)) {
      throw new Error('Выберите шаблон для этого вида документа.');
    }
    const body = String(data.body ?? '');
    const at = now();
    const doc = original || { id: nextDocId(data.kind), stage: 'draft', ownerId: state.actorId,
      version: 1, due: '', events: [], signatures: [], acknowledgments: [] };
    if (original) {
      if (['title', 'unit', 'templateId'].every(key => (data[key] || '') === (original[key] || '')) && original.body === body) {
        return copy(original);
      }
      doc.version += 1;
    }
    Object.assign(doc, { title, kind: data.kind, unit: data.unit, body, templateId: data.templateId || '' });
    event(doc, state.actorId, original ? 'Сохранена новая редакция' : 'Создан черновик', at);
    if (!original) state.docs.unshift(doc);
    persist();
    return copy(doc);
  }
  function transition(id, action, comment) {
    const doc = findDoc(id);
    applyAction(doc, action, state.actorId, String(comment ?? '').trim(), now());
    persist();
    return copy(doc);
  }
  function markRead() {
    const at = now();
    state.readBy = { ...state.readBy, [state.actorId]: at };
    persist();
    return { actorId: state.actorId, lastReadAt: at };
  }
  function addUnit(input) {
    if (state.actorId !== 'manager') throw new Error('Подразделения настраивает руководитель.');
    const name = requireText(input?.name, 'Введите название подразделения.');
    const parentId = input.parentId || null;
    if (parentId && !state.units.some(unit => unit.id === parentId)) throw new Error('Родительское подразделение не найдено.');
    if (state.units.some(unit => unit.parentId === parentId && unit.name.toLowerCase() === name.toLowerCase())) {
      throw new Error('Такое подразделение уже есть в этом разделе.');
    }
    const unit = { id: 'unit-' + (state.units.length + 1), name, parentId };
    state.units.push(unit);
    persist();
    return copy(unit);
  }
  function createTemplate(input) {
    const name = requireText(input?.name, 'Введите название шаблона.');
    checkKind(input.kind);
    const body = requireText(input.body, 'Добавьте текст шаблона.');
    const template = { id: 'tpl-' + (state.templates.length + 1), name, kind: input.kind, body };
    state.templates.push(template);
    persist();
    return copy(template);
  }
  globalThis.BuroModel = Object.freeze({ people, actorIds, stages, kinds, getState, setActor, saveDoc,
    transition, allowedActions, assignee, markRead, addUnit, createTemplate });
})();
