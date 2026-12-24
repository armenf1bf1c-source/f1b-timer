// ============================================================================
//  ui.js - общее для всех экранов (App_v27): язык и вид (день, ночь), перевод текстов,
//  значки, рисунки модели и пульта, окна снизу, запись текста в страницу.
//  Подключается первым. Экраны screens.js берут язык и вид отсюда же.
//    tr('Текст {n}', { n: 5 })  - перевод: ключ - русский текст, английский - в EN ниже;
//    UI.text / UI.html          - менять страницу, только если текст другой (нажатия не пропадают).
// ============================================================================
(function () {
'use strict';
const $ = (q) => document.querySelector(q), all = (q, r) => [...(r || document).querySelectorAll(q)];

/* ---------- Язык и вид: запоминаются в телефоне ---------- */
const mem = {
  get(k, d) { try { return localStorage.getItem(k) || d; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* память закрыта: работаем без неё */ } },
};
const one = (v, list) => (list.includes(v) ? v : list[0]);
const pref = { lang: one(mem.get('f1b.lang'), ['ru', 'en']), look: one(mem.get('f1b.look'), ['auto', 'day', 'night']) };
const mqDark = matchMedia('(prefers-color-scheme: dark)');       // режим iPhone
const subs = [];

/* ---------- Английский ---------- */
const EN = {
  'демо': 'demo',
  'Настройки': 'Settings',
  'Показать все платы F1B': 'Show all F1B boards',
  'Таймер': 'Timer',
  'Пульт': 'Remote',
  'Связь пульта и таймера': 'Remote and timer pairing',
  'Мои номера': 'My numbers',
  'Назад': 'Back',
  'Программа': 'Program',
  'Серво': 'Servo',
  'углы': 'angles',
  'Полёты': 'Flights',
  'Компас и горизонт': 'Compass and horizon',
  'Звук и блинкер': 'Sound and blinker',
  'Пискнуть': 'Beep',
  'Проверить связь': 'Check link',
  'Компас пульта': 'Remote compass',
  'Карта: найти модель': 'Map: find the model',
  '1. Калибровка': '1. Calibrate',
  '2. Сверить': '2. Compare',
  '3. Горизонт': '3. Horizon',
  'телефон': 'phone',
  'тангаж': 'pitch',
  'крен': 'roll',
  'Сбросить горизонт': 'Reset horizon',
  'Открыть файл': 'Open file',
  'Полётов пока нет': 'No flights yet',
  'Таймер запишет полёт сам, от старта до посадки': 'The timer records each flight itself, from launch to landing',
  'Проиграть полёт': 'Play flight',
  'Выйти из полного экрана': 'Exit full screen',
  'Сбоку': 'Side',
  'Сверху': 'Top',
  'Следить': 'Follow',
  'На весь экран': 'Full screen',
  'Время полёта': 'Flight time',
  'Скорость показа': 'Playback speed',
  'Итоги': 'Summary',
  'Графики': 'Charts',
  'Заметки': 'Notes',
  'Погода, ветер, что поменяли': 'Weather, wind, what was changed',
  'Сохранить запись в файл': 'Save recording to file',
  'Карта и слои': 'Map and layers',
  'Показать всё': 'Show everything',
  'Следить за моделью': 'Follow the model',
  'Модель на карте': 'Model on the map',
  'Пульт на карте': 'Remote on the map',
  'GPS пульта ищет место': 'Remote GPS is searching',
  'Спутников {n}. Пульта на карте ещё нет': '{n} sats. The remote is not on the map yet',
  'У пульта ещё нет места по GPS, спутников {n}': 'The remote has no GPS position yet, {n} sats',
  'Подробнее': 'More',
  'Идти к модели': 'Walk to the model',
  'Место модели': 'Model position',
  'Копировать': 'Copy',
  'От старта': 'From launch',
  'GPS модели': 'Model GPS',
  'Курс модели': 'Model heading',
  'Радиосвязь': 'Radio link',
  'Маршрут': 'Route',
  'Открыть в Картах': 'Open in Maps',
  'Включить компас телефона': 'Turn on phone compass',
  'Отмена': 'Cancel',
  'Язык': 'Language',
  'Вид': 'Appearance',
  'Как в iPhone': 'Like iPhone',
  'День': 'Day',
  'Ночь': 'Night',
  'Приложение': 'App',
  'Закрыть': 'Close',
  'Номер написан на плате. Телефон ищет только платы с твоими номерами': 'The number is printed on the board. The phone only looks for boards with your numbers',
  'Новый номер': 'New number',
  'Добавить': 'Add',
  'Плата не нашлась? Показать все': 'Board not found? Show all',
  'Чужие платы не слышно. DT и +1 минута уходят только выбранному таймеру': 'Other boards are ignored. DT and +1 minute go only to the selected timer',
  'Карта': 'Map',
  'Спутник': 'Satellite',
  'Схема': 'Plain',
  'Модель': 'Model',
  'Показать, где я': 'Show where I am',
  'Карта без интернета': 'Offline map',
  'Сохранить вокруг центра карты': 'Save around the map centre',
  '1 км': '1 km',
  '2 км': '2 km',
  '3 км': '3 km',
  'Подробность': 'Detail',
  'Обычная': 'Normal',
  'Высокая': 'High',
  'Что сохранить': 'What to save',
  'Эту карту': 'This map',
  'Обе': 'Both',
  'Удалить': 'Delete',
  '{d}. Полёт {t}, {a} м': '{d}. Flight {t}, {a} m',
  'Полёт удалится из телефона, вернуть его нельзя': 'The flight will be removed from the phone and cannot be restored',
  'F1B, таймер': 'F1B, timer',
  'м': 'm',
  'км': 'km',
  'Жду место модели и телефона': 'Waiting for model and phone position',
  'Модель рядом, смотри вокруг': 'The model is close, look around',
  'Иди на {d}': 'Walk {d}',
  'Компас телефона выключен. Стрелка показывает от севера, север сверху': 'Phone compass is off. The arrow is drawn from north, north is up',
  'Иди прямо': 'Go straight',
  'Развернись назад': 'Turn around',
  'Поверни направо на {a}°': 'Turn right {a}°',
  'Поверни налево на {a}°': 'Turn left {a}°',
  'Модель на {d}, {b}°. Держи телефон ровно, экраном вверх': 'Model is {d}, {b}°. Hold the phone flat, screen up',
  'Точно?': 'Sure?',
  'Показывать пока нечего: жду GPS': 'Nothing to show yet: waiting for GPS',
  'с': 's',
  'мин': 'min',
  'ч': 'h',
  'до модели, {d} {b}°': 'to the model, {d} {b}°',
  'Компас телефона выключен': 'Phone compass is off',
  'высота': 'altitude',
  'подъём': 'climb',
  'данные': 'data age',
  'до модели': 'to model',
  'от старта': 'from launch',
  'куда': 'direction',
  'дБм': 'dBm',
  'радио': 'radio',
  'батареи': 'batteries',
  'Нет интернета': 'No internet',
  'Карта из памяти телефона': 'Map from phone memory',
  '{t} назад': '{t} ago',
  'DT был в {t}': 'DT was at {t}',
  'до DT {t}': 'DT in {t}',
  '3D, {n} спутн.': '3D, {n} sats',
  '2D, {n} спутн.': '2D, {n} sats',
  'ищет, {n} спутн.': 'searching, {n} sats',
  'км/ч': 'km/h',
  'МБ': 'MB',
  'Сохранить карту': 'Save map',
  '{n} кусочков, около {m} МБ': '{n} tiles, about {m} MB',
  'В памяти кусочков: {n}': 'Tiles in memory: {n}',
  'Память недоступна в этом браузере': 'Storage is not available in this browser',
  'Остановить': 'Stop',
  '{a} из {b}': '{a} of {b}',
  'ошибок {n}': '{n} errors',
  'Остановлено. Сохранено {a} из {b}': 'Stopped. Saved {a} of {b}',
  'Сохранено не всё, ошибок {n}. Нажми ещё раз': 'Not everything was saved, {n} errors. Press again',
  'Карта сохранена': 'Map saved',
  'У модели ещё нет места по GPS': 'No GPS position from the model yet',
  'Жду GPS телефона': 'Waiting for phone GPS',
  'Координаты скопированы': 'Coordinates copied',
  'Скопировать не получилось': 'Could not copy',
  'Карты удалены из памяти': 'Maps deleted from memory',
  'Память телефона заполнена': 'Phone storage is full',
  'янв фев мар апр мая июн июл авг сен окт ноя дек': 'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec',
  'новый': 'new',
  'файл': 'file',
  'Скачать новых полётов: {n}': 'Download new flights: {n}',
  'КБ': 'KB',
  'Всё скачано': 'Everything is downloaded',
  'Подключить': 'Connect',
  'Таймер не подключён': 'Timer not connected',
  'Подключаюсь': 'Connecting',
  'Спрашиваю таймер': 'Asking the timer',
  'Таймер в полёте': 'Timer is in flight',
  'Скачать можно после посадки': 'You can download after landing',
  'В таймере записей нет': 'No recordings in the timer',
  'Спросить ещё раз': 'Ask again',
  'Таймер: {e}': 'Timer: {e}',
  'Скачиваю, {p} %': 'Downloading, {p} %',
  '{a} из {b} КБ': '{a} of {b} KB',
  'Записи пустые': 'The recordings are empty',
  'Скачать ещё раз': 'Download again',
  'Прервалось: {e}': 'Interrupted: {e}',
  '{n} на {t}': '{n} at {t}',
  'Этих данных в записи нет': 'This recording has no such data',
  'м/с': 'm/s',
  'серво': 'servo',
  'скорость': 'speed',
  'курс': 'heading',
  'воздух': 'air',
  'DT в {t}': 'DT at {t}',
  'на {t}': 'at {t}',
  'на {d}, {b}°': 'to {d}, {b}°',
  'нет GPS': 'no GPS',
  'среднее в планировании': 'average in glide',
  'был термик': 'there was a thermal',
  'термика не было': 'no thermal',
  'наверху {t} °C': 'at the top {t} °C',
  'нет в записи': 'not in the recording',
  'В': 'V',
  'после {v} В': 'after {v} V',
  'спутн.': 'sats',
  'Полёт № {n}': 'Flight No. {n}',
  '№': 'No.',
  'Не понял файл. Нужна запись полёта CSV': 'Could not read the file. A CSV flight recording is needed',
  'Добавь номер {id} в «Мои номера»': 'Add number {id} to My numbers',
  'Не тот номер: плата не {id}': 'Wrong number: the board is not {id}',
  'Не тот номер: это {a}': 'Wrong number: this is {a}',
  'Нужна плата {b}. Номер выбирается в «Мои номера»': 'Board {b} is needed. Choose the number in My numbers',
  'Таймер: связь восстановлена': 'Timer: link restored',
  'Пульт: связь восстановлена': 'Remote: link restored',
  'Это не таймер и не пульт F1B': 'This is not an F1B timer or remote',
  'В этом браузере нет GPS': 'This browser has no GPS',
  'Компас телефона не разрешён': 'Phone compass is not allowed',
  'Компас телефона включён': 'Phone compass is on',
  'Компас телефона недоступен': 'Phone compass is not available',
  'номер не добавлен': 'no number added',
  'Слышит {id}': 'Hears {id}',
  'таймер': 'timer',
  'пульт': 'remote',
  'Таймер не слышно': 'No timer signal',
  'пульт не слышно': 'no remote signal',
  'Связь потеряна, подключаюсь': 'Link lost, reconnecting',
  'Добавить номер': 'Add number',
  'выбран': 'selected',
  'выбрать': 'select',
  'Номеров пока нет': 'No numbers yet',
  'Номер такого вида: 0T000 таймер, 0P000 пульт': 'Number format: 0T000 for a timer, 0P000 for a remote',
  'Добавлен таймер {id}': 'Timer {id} added',
  'Добавлен пульт {id}': 'Remote {id} added',
  'Не получилось: {e}': 'Did not work: {e}',
  '{p} и {t}': '{p} and {t}',
  'связаны': 'paired',
  'Связать {p} и {t}': 'Pair {p} and {t}',
  'Таймеры пульта {id}': 'Timers of remote {id}',
  'Пульты таймера {id}': 'Remotes of timer {id}',
  'Список пуст: пульт слушает все таймеры': 'The list is empty: the remote listens to every timer',
  'Список пуст: таймер слушает все пульты': 'The list is empty: the timer listens to every remote',
  'Отвязать': 'Unpair',
  'Добавить {id}': 'Add {id}',
  'Подключи таймер и пульт': 'Connect the timer and the remote',
  'другой': 'other',
  'Браузер {b}: Bluetooth есть': 'Browser {b}: Bluetooth available',
  'Браузер {b}: Bluetooth нет': 'Browser {b}: no Bluetooth',
  'Здесь нет Bluetooth. Открой приложение в Bluefy': 'No Bluetooth here. Open the app in Bluefy',
  'Этот браузер не умеет Bluetooth': 'This browser has no Bluetooth',
  'Открой приложение в браузере Bluefy. Пока можно посмотреть демо-режим': 'Open the app in the Bluefy browser. Meanwhile you can try the demo mode',
  'Bluetooth выключен': 'Bluetooth is off',
  'Включи его в настройках iPhone и разреши для Bluefy': 'Turn it on in iPhone settings and allow it for Bluefy',
  'Плата {id} не выбрана': 'Board {id} was not chosen',
  'Плата не выбрана': 'No board was chosen',
  'Если её не было в списке, включи её кнопкой WAKE и проверь номер': 'If it was not in the list, turn it on with the WAKE button and check the number',
  'Если её не было в списке, включи её кнопкой WAKE': 'If it was not in the list, turn it on with the WAKE button',
  'Это таймер, подключаю как таймер': 'This is a timer, connecting it as a timer',
  'Это пульт, подключаю как пульт': 'This is a remote, connecting it as a remote',
  'Не подключилось': 'Could not connect',
  '{e}': '{e}',
  'Подключаюсь к таймеру': 'Connecting to the timer',
  'Подключаюсь к пульту': 'Connecting to the remote',
  'сейчас день': 'now day',
  'сейчас ночь': 'now night',
  'версия {n}': 'version {n}',
  'Вернись назад и подключи пульт': 'Go back and connect the remote',
  'Вернись назад и подключи таймер': 'Go back and connect the timer',
  'Последние данные {a} назад': 'Last data {a} ago',
  'Включи таймер или подними пульт выше': 'Turn on the timer or raise the remote higher',
  'Таймер: {s}, сигнал {n} дБм': 'Timer: {s}, signal {n} dBm',
  'мало заряда': 'low charge',
  'батарея': 'battery',
  'компас': 'compass',
  'GPS есть': 'GPS fix',
  'GPS ищет': 'no GPS fix',
  'Таймер: связь потеряна': 'Timer: link lost',
  'Пульт: связь потеряна': 'Remote: link lost',
  'Не подключено': 'Not connected',
  'Подключи пульт на первом экране': 'Connect the remote on the first screen',
  'Жду данные': 'Waiting for data',
  'Пульт не слышит таймер': 'The remote does not hear the timer',
  'GPS модели ищет место': 'Model GPS is searching',
  'нет пульта': 'no remote',
  'Не слышно': 'No signal',
  'Показано последнее место, {a} назад': 'Last position shown, {a} ago',
  'Спутников {n}. Места модели ещё нет': '{n} sats. No model position yet',
  'Телефону не разрешено место': 'Phone location is not allowed',
  'Настройки iPhone, Конфиденциальность, Службы геолокации, Bluefy: «При использовании» и точное место. Потом обнови страницу': 'iPhone Settings, Privacy, Location Services, Bluefy: While Using and Precise Location. Then reload the page',
  'Если долго, проверь, что Bluefy разрешено место': 'If it takes long, check that Bluefy may use location',
  'по GPS пульта': 'by the remote’s GPS',
  'пульт не подключён': 'remote not connected',
  'GPS пульта ищет, спутников {n}': 'Remote GPS is searching, {n} sats',
  'по GPS таймера': 'by the timer’s GPS',
  'места ещё нет': 'no position yet',
  'Нет данных': 'No data',
  'DT сработал': 'DT released',
  'нет связи': 'no link',
  'Не подключён': 'Not connected',
  'Пульт слышит таймер по радио': 'The remote hears the timer by radio',
  'Нет связи': 'Link lost',
  'В полёте, до DT осталось {t}': 'In flight, DT in {t}',
  'DT сработал. В воздухе {t}': 'DT released. In the air {t}',
  'В воздухе {t}': 'In the air {t}',
  'В воздухе': 'In the air',
  'Серво закрыто. DT {t}': 'Servo closed. DT {t}',
  'Серво открыто. DT {t}': 'Servo open. DT {t}',
  'Серво на команде {n}. DT {t}': 'Servo at command {n}. DT {t}',
  'новых: {n}': 'new: {n}',
  'Компас таймера': 'Timer compass',
  'Пульт не подключён': 'Remote not connected',
  'Прошивка платы старая, калибровки в ней нет': 'The board firmware is old, it has no calibration',
  'Медленно крути модель во все стороны': 'Slowly turn the model in all directions',
  'Медленно крути пульт во все стороны': 'Slowly turn the remote in all directions',
  'Готово. Компас откалиброван': 'Done. The compass is calibrated',
  'Калибровка уже есть.\nПовтори её, если компас врёт': 'Already calibrated.\nRepeat if the compass is wrong',
  'Компас ещё не откалиброван.\nОтойди от машины и железа': 'The compass is not calibrated yet.\nMove away from cars and iron',
  'Дальше: сверить с телефоном': 'Next: compare with the phone',
  'Начать заново': 'Start again',
  'Начать': 'Start',
  'Рядом железо. Отойди от машины и металла': 'Iron nearby. Move away from cars and metal',
  'Встань сзади, у хвоста.\nТелефон над моделью, верхом к носу': 'Stand behind, at the tail.\nPhone above the model, top towards the nose',
  'Держи телефон рядом с пультом,\nверхом в ту же сторону': 'Hold the phone next to the remote,\ntop pointing the same way',
  'Дальше: горизонт': 'Next: horizon',
  'Сверить ещё раз': 'Compare again',
  'Сверить': 'Compare',
  'Прошивка таймера старая, горизонта в ней нет': 'The timer firmware is old, it has no horizon',
  'Готово. Горизонт запомнен': 'Done. The horizon is saved',
  'Подними нос на 20–40° и держи': 'Raise the nose 20–40° and hold',
  'Поставь модель ровно,\nкак в горизонтальном полёте': 'Set the model level,\nas in level flight',
  'Нос поднят, запомнить': 'Nose is up, save',
  'Стоит ровно, запомнить': 'It is level, save',
  'Компас телефона не отвечает': 'The phone compass does not respond',
  'Готово. Сходится с телефоном': 'Done. It matches the phone',
  'таймер ответил «{r}», нужна новая прошивка': 'the timer answered “{r}”, new firmware is needed',
  'в таймере старая прошивка, нужна новая': 'the timer has old firmware, new firmware is needed',
  'Жду ответ': 'Waiting for a reply',
  'Таймер пискнул': 'The timer beeped',
  'Ответ таймера: {r}': 'Timer reply: {r}',
  'Связь есть, ответ за {ms} мс': 'Link is OK, reply in {ms} ms',
  'Таймер и пульт связаны': 'Timer and remote are paired',
  'Демо-режим': 'Demo mode',
  'Выйти из демо': 'Exit demo',
  'С СВ В ЮВ Ю ЮЗ З СЗ': 'N NE E SE S SW W NW',
  'С': 'N',
  'Я': 'Me',
  'Старт': 'Start',
  'DT': 'DT',
  '—': '—',
  'На земле': 'On the ground',
  'Набор': 'Climb',
  'Полёт': 'Flight',
  'Села': 'Landed',
  'Выключен': 'Off',
  'Готов': 'Ready',
  'Взведён': 'Armed',
  'Высота': 'Altitude',
  'Подъём': 'Climb rate',
  'Скорость': 'Speed',
  'Температура': 'Temperature',
  'Крен и тангаж': 'Roll and pitch',
  'Батарея': 'Battery',
  'сплошная: барометр, пунктир: GPS': 'solid: barometer, dotted: GPS',
  'номер команды, 7 это DT': 'command number, 7 is DT',
  'сплошная: крен, пунктир: тангаж': 'solid: roll, dotted: pitch',
  '°': '°',
  '°C': '°C',
  '%': '%',
  'над морем': 'above sea',
  'спутники': 'sats',
  'Наибольшая высота': 'Highest altitude',
  'Высота на DT': 'Altitude at DT',
  'Снос': 'Drift',
  'Снижение': 'Sink',
  'Лучший подъём': 'Best climb',
  'Наибольшая скорость': 'Highest speed',
  'Воздух': 'Air',
  'GPS': 'GPS',
  'Загружаю 3D': 'Loading 3D',
  '3D не загрузился. Закрой экран и открой ещё раз': '3D did not load. Close this screen and open it again',
  'Модель ещё не взлетела: линия появится в полёте': 'Not launched yet: the track will appear in flight',
  'В записи нет места по GPS, 3D не построить': 'No GPS position in this recording, 3D is not possible',
  'нет ответа': 'no reply',
  'не подключён': 'not connected',
  'связь закрыта': 'link closed',
  'плохой ответ': 'bad reply',
  'номер?': 'number?',
  'угол 0..359': 'angle 0..359',
  'нужен номер платы': 'the board number is needed',
  'не тот номер': 'wrong number',
  'Подойди ближе, проверь, что плата включена, и нажми ещё раз': 'Come closer, check that the board is on and press again',
  'Снимки © Esri, Maxar, Earthstar': 'Imagery © Esri, Maxar, Earthstar',
  '© Esri, HERE, Garmin, OpenStreetMap': '© Esri, HERE, Garmin, OpenStreetMap',
  'в полёте': 'in flight',
  'мало поворотов по разным осям - ещё раз': 'not enough turns about different axes, try again',
  'не понял оси - ещё раз, медленнее': 'could not find the axes, try again more slowly',
  'долго - заканчиваю': 'took too long, finishing',
  'нет магнитометра': 'no magnetometer',
  'компас ещё не готов': 'the compass is not ready yet',
  'помеха рядом (железо, магнит)': 'interference nearby (iron, magnet)',
  'сначала шаг 1 (модель ровно)': 'step 1 first (model level)',
  'такого таймера нет в списке': 'this timer is not in the list',
  'таймер не на земле': 'the timer is not on the ground',
};
function tr(s, v) {
  let t = s;
  if (pref.lang === 'en') { t = EN[s]; if (t === undefined) { UI.miss.add(s); t = s; } }
  return v ? t.replace(/\{(\w+)\}/g, (m, k) => (v[k] === undefined ? '' : v[k])) : t;
}
// причины приходят от платы и из live.js по-русски: известные переводим, остальные показываем как есть
const WHY = [[/^команда (\d+) раньше предыдущей$/, 'command $1 is earlier than the previous one'], [/^команда (\d+) позже DT$/, 'command $1 is later than DT'], [/^нет полёта (\d+)$/, 'no flight $1'], [/^уже (\d+)$/, 'already $1'], [/^нужен номер вида (\S+)$/, 'a number like $1 is needed']];
const why = (s) => { if (pref.lang !== 'en') return s; if (EN[s] !== undefined) return EN[s]; const w = WHY.find((x) => x[0].test(s)); return w ? s.replace(w[0], w[1]) : s; };

/* ---------- Значки: один набор, 24x24, линия ---------- */
const IC = {
  back: 'M15 5l-7 7 7 7', fwd: 'M9 5l7 7-7 7', check: 'M4 12.5l5.2 5.2L20 7', warn: 'M12 3.5L22 20.5H2zM12 10v4.5M12 17.4v.1',
  set: 'M4 7h7.5M16.5 7H20M4 17h3.5M12.5 17H20M11.5 7a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0M7.5 17a2.5 2.5 0 1 0 5 0a2.5 2.5 0 1 0-5 0',
  play: 'M8 5l11 7-11 7z', pause: 'M8 5v14M16 5v14', plug: 'M4 4l16 16M7 12a5 5 0 0 0 7 4.6M17 12a5 5 0 0 0-5-5', wait: 'M12 4a8 8 0 1 1-8 8',
  down: 'M12 4v15M5.5 12.5L12 19l6.5-6.5', layers: 'M12 4l9 5-9 5-9-5zM3 14l9 5 9-5', close: 'M6 6l12 12M18 6L6 18',
  full: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5', small: 'M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5',
  all: 'M4 8V4h4M20 8V4h-4M4 16v4h4M20 16v4h-4M9 12a3 3 0 1 0 6 0a3 3 0 1 0-6 0',
  pult: 'M7 7.5h10v14H7zM15 7.5V2.5M9.5 10h5v5h-5zM9.5 18.3v.1M12 18.3v.1M14.5 18.3v.1', aim: 'M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4M6.5 12a5.5 5.5 0 1 0 11 0a5.5 5.5 0 1 0-11 0M12 12v.1',
  plane: 'M12 3v17M2 10.5l5-1.3h10l5 1.3M8.5 20h7', net: 'M4 4l16 16M8.5 16.5a5 5 0 0 1 7 0M5 13a10 10 0 0 1 5-2.7M19 13a10 10 0 0 0-3-2M12 20v.1',
};
function icon(el, name) {                                         // значок в готовый <svg data-ic>
  if (el.dataset.ic === name && el.firstChild) return;
  const s = el.dataset.s || 24;
  el.dataset.ic = name; el.setAttribute('class', 'ic'); el.setAttribute('width', s); el.setAttribute('height', s);
  el.setAttribute('viewBox', '0 0 24 24'); el.setAttribute('stroke-width', el.dataset.w || 1.5); el.setAttribute('aria-hidden', 'true');
  el.innerHTML = '<path d="' + IC[name] + '"/>';
}
const ic = (n, s, w) => `<svg class="ic" width="${s || 24}" height="${s || 24}" viewBox="0 0 24 24" stroke-width="${w || 1.5}" aria-hidden="true"><path d="${IC[n]}"/></svg>`;

/* ---------- Рисунки: модель F1B сверху, пульт, телефон ---------- */
const PLANE = '<path d="M0-46V70M-150-9L-92-17L0-20L92-17L150-9V-1L92 3L0 5L-92 3L-150-1ZM-92-17V3M92-17V3M-32 60H32V69H-32ZM-20-46Q0-52 20-46"/>';
const PULT = '<path d="M22-42V-70"/><rect x="-36" y="-42" width="72" height="112" rx="10"/><rect x="-26" y="-31" width="52" height="60" rx="3"/><circle cx="-18" cy="50" r="6.5"/><circle cx="0" cy="50" r="6.5"/><circle cx="18" cy="50" r="6.5"/>';
const DRAW = {
  model: `<svg viewBox="-160 -58 320 136" class="draw">${PLANE}</svg>`,
  pult: `<svg viewBox="-160 -74 320 150" class="draw">${PULT}<path d="M52-58a22 22 0 0 1 0 26M64-66a36 36 0 0 1 0 42"/></svg>`,
  // сверка компаса: телефон над моделью (человек сзади, у хвоста); для пульта - рядом с пультом
  alignTimer: `<svg viewBox="-170 -120 340 262" class="draw"><path d="M0-112V-84M-7-104L0-112L7-104" class="ac" stroke-width="2.4"/><g transform="translate(0 -18)" class="mu">${PLANE}</g><rect x="-24" y="-24" width="48" height="94" rx="9" class="ac fil"/><path d="M0 38V8M-8 17L0 8L8 17" class="ac"/><g class="mu"><circle cx="0" cy="104" r="9"/><path d="M-20 134a20 17 0 0 1 40 0"/></g></svg>`,
  alignPult: `<svg viewBox="-170 -120 340 262" class="draw"><path d="M0-112V-84M-7-104L0-112L7-104" class="ac" stroke-width="2.4"/><g transform="translate(-60 10)">${PULT}</g><g transform="translate(60 14)"><rect x="-29" y="-58" width="58" height="116" rx="10" class="ac fil"/><path d="M0 12V-24M-9-14L0-24L9-14" class="ac"/></g><g class="mu"><circle cx="0" cy="104" r="9"/><path d="M-20 134a20 17 0 0 1 40 0"/></g></svg>`,
};

/* ---------- Запись в страницу: только если стало другим ---------- */
const text = (el, t) => { t = String(t ?? ''); if (el.textContent !== t) el.textContent = t; };
const html = (el, h) => { if (el.uiH !== h) { el.uiH = h; el.innerHTML = h; } };
const unit = (v, u) => `${v}${u ? ` <small>${u}</small>` : ''}`;
// строка фактов: list - [[число, единица, подпись, цвет числа, цвет подписи], ...]; лишние ячейки прячутся
function facts(box, list) {
  [...box.children].forEach((d, i) => {
    const f = list[i]; d.hidden = !f; if (!f) return;
    html(d.firstElementChild, unit(f[0], f[1])); d.firstElementChild.className = f[3] || '';
    text(d.lastElementChild, f[2]); d.lastElementChild.className = f[4] || '';
  });
}

/* ---------- Окна снизу ---------- */
const onOpen = {};                                                // что сделать при открытии: UI.onOpen.layers = () => ...
function sheet(name) {
  all('#over > .sheet-bg').forEach((e) => { e.hidden = e.id !== 'sh-' + name; });
  const s = name && $('#sh-' + name + ' .sheet'); if (s) s.scrollTop = 0;
  if (name && onOpen[name]) onOpen[name]();
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-sheet]');
  if (b) { sheet(b.dataset.sheet); return; }
  if (e.target.closest('#over [data-close]') || e.target.parentElement === $('#over') && e.target.classList.contains('sheet-bg')) sheet('');
});
document.addEventListener('keydown', (e) => { if (e.key === 'Escape') sheet(''); });

/* ---------- Язык, вид и размер экрана - на все экраны ---------- */
const day = () => (pref.look !== 'auto' ? pref.look === 'day' : !mqDark.matches);
function apply(root) {                                            // тексты data-i и подписи
  all('[data-i]', root).forEach((e) => text(e, tr(e.dataset.i)));
  all('[data-ia]', root).forEach((e) => e.setAttribute('aria-label', tr(e.dataset.ia)));
  all('[data-ip]', root).forEach((e) => { e.placeholder = tr(e.dataset.ip); });
}
function look() {
  const d = day(), a = $('#app'), h = a.clientHeight > 800 ? 'tall' : 'norm', w = a.clientWidth < 390 ? 'narrow' : 'norm';
  all('#app .phone').forEach((e) => { e.dataset.look = d ? 'day' : 'night'; e.dataset.h = h; e.dataset.w = w; });
  document.documentElement.lang = pref.lang;
  const m = $('meta[name="theme-color"]'), c = d ? '#FFFFFF' : '#0E0E0D'; if (m.content !== c) m.content = c;
  document.body.style.background = c;
}
function changed() { look(); apply(); subs.forEach((f) => f()); }

const UI = window.UI = {
  pref, day, tr, why, icon, ic, DRAW, PLANE, PULT, text, html, unit, facts, sheet, onOpen, apply, miss: new Set(), EN,
  dot: () => (pref.lang === 'en' ? '.' : ','),
  on(f) { subs.push(f); },                                        // позвать, когда сменили язык или вид
  set(k, v) { if (pref[k] === v) return; pref[k] = v; mem.set('f1b.' + k, v); changed(); },
};
window.tr = tr;
all('svg[data-ic]').forEach((e) => { const n = e.dataset.ic; delete e.dataset.ic; icon(e, n); });
all('[data-draw]').forEach((e) => { e.innerHTML = DRAW[e.dataset.draw]; });
look(); apply();
mqDark.addEventListener('change', changed);                       // iPhone сменил день на ночь: меняемся сразу
new ResizeObserver(look).observe($('#app'));
if (document.fonts) document.fonts.load('300 16px "Science Gothic"', 'Аа0').catch(() => {});   // чтобы первый показ не мигал
})();
