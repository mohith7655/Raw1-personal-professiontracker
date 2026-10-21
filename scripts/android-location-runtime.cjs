/** Exercise the real debug app's native notification path without a test-only app route. */
const fs = require('node:fs');
const path = require('node:path');
const WebSocket = require('../mobile/node_modules/ws');

async function main() {
  let target;
  for (let attempt = 0; attempt < 30; attempt++) {
    const targets = await fetch('http://127.0.0.1:8081/json/list').then((r) => r.json());
    target = targets.find((item) => item.webSocketDebuggerUrl && item.title.includes('Hermes')) ?? targets[0];
    if (target?.webSocketDebuggerUrl) break;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  if (!target?.webSocketDebuggerUrl) throw new Error('Open the Android development app through Metro first.');
  const socket = new WebSocket(target.webSocketDebuggerUrl, { origin: 'http://127.0.0.1:8081' });
  await new Promise((resolve, reject) => { socket.onopen = resolve; socket.onerror = reject; });
  let sequence = 0;
  const pending = new Map();
  socket.onmessage = ({ data }) => {
    const reply = JSON.parse(data);
    if (reply.id) {
      const task = pending.get(reply.id);
      pending.delete(reply.id);
      if (reply.error) task.reject(new Error(JSON.stringify(reply.error)));
      else task.resolve(reply.result);
    }
  };
  const call = (method, params) => new Promise((resolve, reject) => {
    const id = ++sequence;
    pending.set(id, { resolve, reject });
    socket.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => {
    const reply = await call('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (reply.exceptionDetails) throw new Error(JSON.stringify(reply.exceptionDetails));
    return reply.result.value;
  };
  // React Native's Promise is a polyfill. Hermes CDP does not await that object.
  const evaluateAsync = async (expression) => {
    await evaluate(`globalThis.qaDone = false; globalThis.qaError = null; Promise.resolve(${expression}).then(
      value => { globalThis.qaValue = value; globalThis.qaDone = true; },
      error => { globalThis.qaError = String(error); globalThis.qaDone = true; }); undefined;`);
    for (let attempt = 0; attempt < 150; attempt++) {
      await new Promise((resolve) => setTimeout(resolve, 200));
      const result = await evaluate('({ done: globalThis.qaDone, value: globalThis.qaValue, error: globalThis.qaError })');
      if (result.done) {
        if (result.error) throw new Error(result.error);
        return result.value;
      }
    }
    throw new Error('Timed out waiting for the Android runtime.');
  };
  await call('Runtime.enable', {});
  const setup = `
    globalThis.qaModule = (name) => {
      const found = [...__r.getModules()].find(([id, module]) => module.verboseName?.replace(/\\\\/g, '/').endsWith(name));
      if (!found) throw new Error('Module not loaded: ' + name);
      return __r(found[0]);
    };
  `;
  await evaluate(setup);
  const action = process.argv[2] ?? 'state';
  let result;
  if (action === 'modules') {
    result = await evaluate(`[...__r.getModules()].map(([id, module]) => [id, module.verboseName]).filter(([id, name]) => name?.includes('discover') || name?.includes('store.ts') || name?.includes('async-storage') && name?.endsWith('index.ts') || name?.includes('expo-notifications') && name?.endsWith('index.ts'))`);
  } else if (action === 'permission') {
    result = await evaluateAsync(`qaModule('src/notify.ts').ensurePermission()`);
  } else if (action === 'notifications' || action === 'clear-offers') {
    result = await evaluateAsync(`(async () => {
      const api = qaModule('expo-notifications/build/index.js');
      const notes = await api.getPresentedNotificationsAsync();
      const offers = notes.filter(note => note.request.content.data?.kind === 'discover' && note.request.content.data?.name === 'QA Studio Cafe');
      ${action === 'clear-offers' ? 'await Promise.all(offers.map(note => api.dismissNotificationAsync(note.request.identifier)));' : ''}
      return offers.map(note => ({ id: note.request.identifier, data: note.request.content.data }));
    })()`);
  } else if (action === 'offer') {
    const offset = Number(process.argv[3] ?? 0);
    result = await evaluateAsync(`(async () => {
      const discover = qaModule('src/places/discover.native.ts');
      const storage = qaModule('@react-native-async-storage/async-storage/src/index.ts').default;
      await storage.removeItem('personal-tracker:discover-trail');
      await discover.armDiscoverButtons();
      const store = qaModule('src/store.ts');
      await discover.saveKnownPlaces(store.getState(), store.getJournalScope());
      const now = Date.now(), since = now - 10 * 60000;
      const results = [];
      for (let minute = 0; minute <= 10; minute++) {
        const at = since + minute * 60000;
        results.push(await discover.considerFix({ latitude: 12.9716 + ${offset}, longitude: 77.5946, at }, at));
      }
      return { results, since };
    })()`);
  } else if (action === 'notify') {
    const offset = Number(process.argv[3] ?? 0);
    result = await evaluateAsync(`qaModule('expo-notifications/build/index.js').scheduleNotificationAsync({
      content: { title: 'Add this location to your journal?', body: 'Android QA stop', categoryIdentifier: 'record-place',
        data: { kind: 'discover', latitude: 12.9716 + ${offset}, longitude: 77.5946, name: 'QA Studio Cafe', since: Date.now() - 600000 } },
      trigger: null,
    })`);
  } else if (action === 'time-fixture') {
    result = await evaluateAsync(`(async () => {
      const store = qaModule('src/store.ts');
      const state = store.getState();
      const places = [['QA Home', 'home', 12.90], ['QA Gym', 'gym', 12.91], ['QA Office', 'work', 12.92]].map(([name,kind,latitude]) =>
        state.places.find(p => p.name === name) ?? store.actions.addPlace(name, 'Android QA', latitude, 77.59, 150, kind));
      const start = new Date(); start.setHours(0,0,0,0);
      const points = [];
      for (const [index,from,to] of [[0,30,90],[1,120,150],[2,180,210]]) {
        for (let minute=from; minute<=to; minute++) points.push({ latitude: places[index].latitude, longitude: places[index].longitude, at: +start + minute*60000, accuracy: 10 });
      }
      store.actions.recordLocationHistory(points);
      const history = qaModule('src/places/locationHistory.ts');
      await Promise.all(points.map(point=>history.recordLocation(store.getJournalScope(), point)));
      return { points: points.length, places: places.map(p=>({id:p.id,name:p.name})) };
    })()`);
  } else if (action === 'capture-state') {
    result = await evaluateAsync(`(async () => {
      const store = qaModule('src/store.ts');
      const points = await qaModule('src/places/locationHistory.ts').recordedLocations(store.getJournalScope());
      const location = qaModule('expo-location/build/Location.js');
      return { scope:store.getJournalScope(), tracking:store.getState().trackLocation, recorded:points,
        plan:await qaModule('@react-native-async-storage/async-storage/src/index.ts').default.getItem('personal-tracker:discover-places'),
        sampling:await qaModule('@react-native-async-storage/async-storage/src/index.ts').default.getItem('personal-tracker:discover-sampling'),
        lastKnown:await location.getLastKnownPositionAsync(),
        running:await location.hasStartedLocationUpdatesAsync('personal-tracker:discover'),
        foreground:await location.getForegroundPermissionsAsync(), background:await location.getBackgroundPermissionsAsync() };
    })()`);
  } else {
    result = await evaluate(`(() => {
      const state = qaModule('src/store.ts').getState();
      return { places: state.places, visits: state.visits, people: state.people,
        trackLocation: state.trackLocation, locationHistory: state.locationHistory, locationGoals: state.locationGoals };
    })()`);
  }
  const folder = path.resolve(__dirname, '../artifacts/android-location');
  fs.mkdirSync(folder, { recursive: true });
  fs.writeFileSync(path.join(folder, `${action}.json`), JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result, null, 2));
  socket.close();
}

main().catch((error) => { console.error(error); process.exit(1); });
