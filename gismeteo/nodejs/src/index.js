const configs = require('./configs/configs.js'),
      fs = require('fs'),
      path = require('path'),
      redis = require('./services/redis.js'),
      execSync = require('child_process').execSync,
      webSocketClient = require('./services/webSocketClient.js');

const GM_CODE = {
  1: 'Нет заметных возмущений',
  2: 'Небольшие возмущения',
  3: 'Слабая геомагнитная буря',
  4: 'Малая геомагнитная буря',
  5: 'Умеренная геомагнитная буря',
  6: 'Сильная геомагнитная буря',
  7: 'Жесткий геомагнитный шторм',
  8: 'Экстремальный шторм'
};

const WIND_CODE = {
  0: 'Штиль',
  1: 'Северный',
  2: 'Северо-восточный',
  3: 'Восточный',
  4: 'Юго-восточный',
  5: 'Южный',
  6: 'Юго-западный',
  7: 'Западный',
  8: 'Северо-западный'
};

const extractWeatherData = (raw) => {
  let parsed = raw;
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed);
    } catch (err) {
      return { weather: null, raw };
    }
  }

  if (!parsed || typeof parsed !== 'object') {
    return { weather: null, raw: parsed };
  }

  // Стандартный формат Gismeteo API v2: { meta: {...}, response: {...} }
  if (parsed.response && typeof parsed.response === 'object') {
    return { weather: parsed.response, raw: parsed };
  }

  // На случай если сервер вернул объект погоды в data или без обёртки response
  if (parsed.data && typeof parsed.data === 'object' && parsed.data.description) {
    return { weather: parsed.data, raw: parsed };
  }
  if (parsed.description && typeof parsed.description === 'object') {
    return { weather: parsed, raw: parsed };
  }

  return { weather: null, raw: parsed };
};

const setGisInfo = async () => {
  try {
    if (!webSocketClient.api || typeof webSocketClient.api.gisInfo !== 'function') {
      console.warn('setGisInfo: метод gisInfo недоступен');
      return;
    }

    const gisParse = await webSocketClient.api.gisInfo(configs.city.code);
    const { weather, raw } = extractWeatherData(gisParse);

    if (!weather) {
      console.error(
        'setGisInfo: некорректный ответ от gisInfo (отсутствует response):',
        JSON.stringify(raw)
      );
      return;
    }

    const description = weather.description?.full ?? 'Нет данных';
    const tempAir = weather.temperature?.air?.C ?? '—';
    const humidity = weather.humidity?.percent ?? '—';
    const pressure = weather.pressure?.mm_hg_atm ?? '—';
    const cloudiness = weather.cloudiness?.percent ?? '—';
    const gmText = GM_CODE[weather.gm] ?? 'Нет данных';
    const windDir = WIND_CODE[weather.wind?.direction?.scale_8] ?? 'Нет данных';
    const windSpeed = weather.wind?.speed?.m_s ?? '—';

    const spaces = '       ';
    const txtVis = [
      spaces + configs.city.name,
      spaces + description,
      spaces + 'Температура: ' + tempAir + String.fromCharCode(176),
      spaces + 'Влажность: ' + humidity + '%',
      spaces + 'Давление: ' + pressure + 'мм',
      spaces + 'Облачность: ' + cloudiness + '%',
      spaces + 'Геомагнитноcть: ' + gmText,
      spaces + 'Ветер: ' + windDir + ',' + windSpeed + 'м/с',
      spaces + 'Данные получены с ресурса https://www.gismeteo.ru'
    ].join('\n');

    if (redis.client.isReady) {
      const ttl = Math.ceil(configs.counMSupd / 500 + 30);
      await redis.client.set('gisMeteoInfo', txtVis, { EX: ttl });
    } else {
      console.warn('setGisInfo: Redis не готов, запись gisMeteoInfo пропущена');
    }

    if (weather.icon) {
      const iconSrc = path.join(__dirname, 'icons', `${weather.icon}.png`);
      const iconDst = path.join(__dirname, 'cashe', 'icon.png');
      if (fs.existsSync(iconSrc)) {
        fs.mkdirSync(path.dirname(iconDst), { recursive: true });
        fs.copyFileSync(iconSrc, iconDst);
      } else {
        console.warn('setGisInfo: иконка не найдена:', iconSrc);
      }
    }
  } catch (err) {
    console.error('setGisInfo error:', err);
  }
};

const updateSensors = async () => {
  try {
    if (!redis.client.isReady) return;

    const sensorRes = execSync('sensors').toString().slice(0, -1).split(/\r?\n/g);
    let cpuInfo = 'CPU';
    for (let i = 0; i < sensorRes.length; i++) {
      const str = sensorRes[i];
      if (str.indexOf('Tctl:') > -1) {
        cpuInfo += ' TEMP: ' + str.substring(15, 23);
        break;
      }
    }
    await redis.client.set('cpuInfo', cpuInfo, { EX: configs.redis.expire + 1 });

    let hardInfo = 'TEMP: ';
    for (let i = 0; i < sensorRes.length; i++) {
      const str = sensorRes[i];
      if (str.indexOf('Composite:') > -1) {
        hardInfo += str.substring(15, 23);
        break;
      }
    }
    await redis.client.set('hardInfo', hardInfo, { EX: configs.redis.expire + 1 });
  } catch (err) {
    console.error('updateSensors error:', err.message);
  }
};

let initialized = false;

const startApp = () => {
  if (initialized) return;
  initialized = true;

  let wsTimerStarted = false;
  let wsConnecting = false;

  const connectAndStartGis = async () => {
    if (wsTimerStarted || wsConnecting || !configs.webServerConfigs) return;
    wsConnecting = true;
    try {
      const resWsCon = await webSocketClient.init();
      if (resWsCon && !wsTimerStarted) {
        wsTimerStarted = true;
        clearInterval(timerId0);
        await setGisInfo();
        setInterval(() => {
          setGisInfo();
        }, configs.counMSupd);
      }
    } catch (err) {
      console.error('WebSocket init error:', err);
    } finally {
      wsConnecting = false;
    }
  };

  const timerId0 = setInterval(connectAndStartGis, configs.counMSupd / 2);
  connectAndStartGis();

  setInterval(() => {
    updateSensors();
  }, configs.redis.expire * 1000);
};

redis.client.on('ready', startApp);
if (redis.client.isReady) {
  startApp();
}
