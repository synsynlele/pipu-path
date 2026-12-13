// Publish dates still choose which clips are in each page. Mix only the bounded
// page after applying all audience and visibility rules; never sort the cursor.
export function discoveryWindow(value?: string | null, time = Date.now()) {
  const today = Math.floor(time / 86_400_000);
  if (value && /^\d{1,6}$/.test(value)) {
    const previous = Number(value);
    if (previous <= today && previous >= today - 7) return String(previous);
  }
  return String(today);
}

function score(value: string) {
  // A non-cryptographic hash used only for ordering, not to authorise access.
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++)
    hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  hash ^= hash >>> 16;
  hash = Math.imul(hash, 0x7feb352d);
  hash ^= hash >>> 15;
  return hash >>> 0;
}

export function mixDiscoveryPage<T>(
  items: readonly T[],
  seed: string,
  identity: (item: T) => { id: string; creator?: string },
  preceding?: string,
): T[] {
  const queue = items
    .map((item) => {
      const { id, creator } = identity(item);
      return { item, id, creator, rank: score(seed + ":" + id) };
    })
    .sort(
      (a, b) => a.rank - b.rank || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
    );
  const mixed: T[] = [];
  let lastCreator = preceding;
  while (queue.length > 0) {
    const counts = new Map<string, number>();
    for (const { creator } of queue)
      if (creator) counts.set(creator, (counts.get(creator) ?? 0) + 1);
    const remaining = queue.length - 1;
    const diverse = ({ creator }: (typeof queue)[number]) =>
      !lastCreator || creator !== lastCreator;
    // Preserve the shuffled preference unless taking that clip now would
    // force repeats later. If repeats are unavoidable, delay them.
    const balanced = queue.findIndex((entry) => {
      if (!diverse(entry)) return false;
      for (const [creator, count] of counts) {
        const same = creator === entry.creator;
        const max = same ? Math.floor(remaining / 2) : Math.ceil(remaining / 2);
        if (count - Number(same) > max) return false;
      }
      return true;
    });
    const index = balanced >= 0 ? balanced : queue.findIndex(diverse);
    const [next] = queue.splice(Math.max(0, index), 1);
    mixed.push(next.item);
    lastCreator = next.creator;
  }
  return mixed;
}

export function discoveryCycle(value?: string | null) {
  if (!value || !/^\d{1,6}$/.test(value)) return 0;
  return Number(value);
}

export function nextDiscoveryCycle(cycle: number) {
  return cycle >= 999_999 ? 0 : cycle + 1;
}

export function mixDiscoveryCycle<T>(
  items: readonly T[],
  seed: string,
  cycle: number,
  identity: (item: T) => { id: string; creator?: string },
): T[] {
  const base = mixDiscoveryPage(items, seed, identity);
  if (cycle === 0 || base.length < 2) return base;
  const lead = base[cycle % base.length];
  const { id, creator } = identity(lead);
  return [
    lead,
    ...mixDiscoveryPage(
      base.filter((item) => identity(item).id !== id),
      seed + ":" + cycle,
      identity,
      creator,
    ),
  ];
}
