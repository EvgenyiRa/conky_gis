// Создаётся экземпляр клиента
const configs = require('../configs/configs.js'),
      WebSocketClient = require('websocket').client;

console.log("Подключение к серверу " + configs.webServer + " по WebSocket");

const METHOD_TIMEOUT_MS = 15000;
const INIT_TIMEOUT_MS = 15000;

let wsClient = null;
let initPromise = null;

const wsStat = {
  connect: false,
  auth: false,
  dataUpdate: false,
  connection: null
};

const api = {};

const resetState = () => {
  wsStat.connect = false;
  wsStat.auth = false;
  wsStat.dataUpdate = false;
  wsStat.connection = null;
};

const callMethod = (method, args) => new Promise((resolve) => {
  const conn = wsStat.connection;
  if (!conn || !conn.connected || !wsStat.auth || !wsStat.connect) {
    resolve(false);
    return;
  }

  let finished = false;
  let timer = null;

  const cleanup = () => {
    if (timer) {
      clearTimeout(timer);
      timer = null;
    }
    conn.removeListener('message', onMessage);
    conn.removeListener('close', onDisconnect);
    conn.removeListener('error', onDisconnect);
  };

  const finish = (value) => {
    if (finished) return;
    finished = true;
    cleanup();
    resolve(value);
  };

  const onDisconnect = () => {
    finish(false);
  };

  const onMessage = (event) => {
    if (event.type !== 'utf8') return;
    try {
      const result = JSON.parse(event.utf8Data);
      if (result && (result.type === 'auth' || result.type === 'authRes')) {
        return;
      }
      if (result && Object.prototype.hasOwnProperty.call(result, 'data')) {
        finish(result.data);
      } else {
        finish(result);
      }
    } catch (err) {
      console.error(`wsClient: ошибка парсинга ответа метода ${method}:`, err.message);
      finish(false);
    }
  };

  timer = setTimeout(() => {
    console.error(`wsClient: таймаут ожидания ответа метода ${method} (${METHOD_TIMEOUT_MS}ms)`);
    finish(false);
  }, METHOD_TIMEOUT_MS);

  conn.on('message', onMessage);
  conn.once('close', onDisconnect);
  conn.once('error', onDisconnect);

  try {
    conn.sendUTF(JSON.stringify({
      type: "method",
      method: method,
      args: args
    }));
  } catch (err) {
    console.error(`wsClient: ошибка отправки метода ${method}:`, err.message);
    finish(false);
  }
});

const registerMethod = (method) => {
  api[method] = async (...args) => {
    if (wsStat.auth && wsStat.connect && wsStat.connection && wsStat.connection.connected) {
      return callMethod(method, args);
    }

    const reconnected = await init();
    if (reconnected) {
      return callMethod(method, args);
    }
    return false;
  };
};

const init = () => {
  if (wsStat.connect && wsStat.auth && wsStat.connection && wsStat.connection.connected) {
    return Promise.resolve(true);
  }
  if (initPromise) {
    return initPromise;
  }

  initPromise = new Promise((resolve) => {
    let settled = false;
    let initTimer = null;

    const finishInit = (ok) => {
      if (settled) return;
      settled = true;
      if (initTimer) {
        clearTimeout(initTimer);
        initTimer = null;
      }
      initPromise = null;
      resolve(ok);
    };

    resetState();
    wsClient = new WebSocketClient();

    initTimer = setTimeout(() => {
      console.error(`wsClient: таймаут подключения/авторизации (${INIT_TIMEOUT_MS}ms)`);
      wsAbort();
      finishInit(false);
    }, INIT_TIMEOUT_MS);

    wsClient.on('connect', (connection) => {
      console.log('WebSocket Client Connected');
      wsStat.connect = true;
      wsStat.connection = connection;

      connection.on('error', (error) => {
        console.error("Connection Error: " + error.toString());
        resetState();
        finishInit(false);
      });

      connection.on('close', () => {
        console.log('Connection close');
        resetState();
        finishInit(false);
      });

      connection.on('message', (message) => {
        if (message.type !== 'utf8') return;
        try {
          const dataP = JSON.parse(message.utf8Data);
          if (dataP.type === 'auth') {
            const request = {
              type: 'auth',
              message: "it's my, open!",
              key: configs.webServerConfigs.key
            };
            connection.sendUTF(JSON.stringify(request));
          } else if (dataP.type === 'authRes') {
            wsStat.auth = Boolean(dataP.data && dataP.data.auth);
            console.log('Auth result', dataP.data);
            if (wsStat.auth && Array.isArray(dataP.data.methods)) {
              for (const method of dataP.data.methods) {
                registerMethod(method);
              }
              finishInit(true);
            } else {
              finishInit(false);
            }
          }
        } catch (err) {
          console.error('try wsServer err msg: ', err);
        }
      });
    });

    wsClient.on('connectFailed', (error) => {
      console.error('connectFailed ' + error.toString());
      resetState();
      finishInit(false);
    });

    wsClient.connect(configs.webSocketServer);
  });

  return initPromise;
};

const wsAbort = () => {
  if (wsStat.connection && wsStat.connection.connected) {
    wsStat.connection.close();
  }
  if (wsClient) {
    wsClient.abort();
  }
  resetState();
};

module.exports.init = init;
module.exports.api = api;
module.exports.wsAbort = wsAbort;
