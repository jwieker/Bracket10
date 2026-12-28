// A small in-memory Firestore, just enough for the repositories the scoring
// tests run through. Documents live in one Map keyed by their path.
const store = new Map();
const copy = (v) => (v === undefined ? v : structuredClone(v));

function snapshot(ref) {
  const data = store.get(ref.path);
  return {
    id: ref.id,
    ref,
    exists: data !== undefined,
    data: () => copy(data),
  };
}

function hasUndefined(value) {
  if (value === undefined) return true;
  if (value === null || typeof value !== 'object') return false;
  return Object.values(value).some(hasUndefined);
}

function write(ref, data) {
  // Real Firestore rejects undefined values, however deeply nested.
  if (hasUndefined(data)) throw new Error(`Undefined value in ${ref.path}`);
  store.set(ref.path, copy(data));
}

function update(ref, data) {
  if (!store.has(ref.path)) throw new Error(`No document: ${ref.path}`);
  write(ref, { ...store.get(ref.path), ...data });
}

function create(ref, data) {
  if (store.has(ref.path)) throw new Error(`Already exists: ${ref.path}`);
  write(ref, data);
}

const MATCHERS = {
  '==': (field, value) => field === value,
  'array-contains': (field, value) => !!field?.includes(value),
  'array-contains-any': (field, values) =>
    values.some((v) => field?.includes(v)),
};

function compare(a, b) {
  if (a === b) return 0;
  return a < b ? -1 : 1;
}

function query(path, filters = [], max = Infinity, order = null) {
  return {
    where(field, op, value) {
      if (!MATCHERS[op]) throw new Error(`Unsupported operator: ${op}`);
      return query(path, [...filters, [field, op, value]], max, order);
    },
    orderBy: (field, direction = 'asc') =>
      query(path, filters, max, { field, direction }),
    limit: (n) => query(path, filters, n, order),
    async get() {
      const depth = path.split('/').length + 1;
      const docs = [...store.keys()]
        .filter((key) => key.startsWith(`${path}/`))
        .filter((key) => key.split('/').length === depth)
        .map((key) => snapshot(docRef(key)))
        .filter((doc) =>
          filters.every(([field, op, value]) =>
            MATCHERS[op](doc.data()[field], value),
          ),
        );
      if (order) {
        const { field, direction } = order;
        const key = (doc) =>
          field === '__name__' ? doc.id : doc.data()[field];
        docs.sort((a, b) => compare(key(a), key(b)));
        if (direction === 'desc') docs.reverse();
      }
      docs.splice(max);
      return { docs, empty: docs.length === 0, size: docs.length };
    },
  };
}

function collectionRef(path) {
  return { ...query(path), doc: (id) => docRef(`${path}/${id}`) };
}

function docRef(path) {
  const ref = {
    path,
    id: path.split('/').pop(),
    collection: (name) => collectionRef(`${path}/${name}`),
    get: async () => snapshot(ref),
    set: async (data) => write(ref, data),
    update: async (data) => update(ref, data),
    delete: async () => store.delete(path),
  };
  return ref;
}

const writer = {
  set: write,
  update,
  create,
  delete: (ref) => store.delete(ref.path),
};

export const db = {
  collection: collectionRef,
  getAll: async (...refs) => refs.map(snapshot),
  batch() {
    const ops = [];
    const queue = (fn) => (ref, data) => ops.push(() => fn(ref, data));
    return {
      set: queue(writer.set),
      update: queue(writer.update),
      create: queue(writer.create),
      delete: queue(writer.delete),
      commit: async () => ops.forEach((op) => op()),
    };
  },
  // As in real Firestore, a transaction must finish reading before it writes.
  async runTransaction(fn) {
    let wrote = false;
    const read = () => {
      if (wrote) throw new Error('Transaction read after write');
    };
    const mark = (op) => (ref, data) => {
      wrote = true;
      return op(ref, data);
    };
    return fn({
      set: mark(writer.set),
      update: mark(writer.update),
      create: mark(writer.create),
      delete: mark(writer.delete),
      get: async (target) => (read(), target.get()),
      getAll: async (...refs) => (read(), refs.map(snapshot)),
    });
  },
};

export const resetDb = () => store.clear();
