# TeamBoard - Kanban-доска для студенческой команды

[![CI](https://github.com/gleb-khryapin/up-mdk-02.02-Ivanov-Khryaping/actions/workflows/ci.yml/badge.svg)](https://github.com/gleb-khryapin/up-mdk-02.02-Ivanov-Khryaping/actions/workflows/ci.yml)
![Покрытие тестами](https://img.shields.io/badge/%D0%BF%D0%BE%D0%BA%D1%80%D1%8B%D1%82%D0%B8%D0%B5-98%25-brightgreen)
![Тесты](https://img.shields.io/badge/%D1%82%D0%B5%D1%81%D1%82%D1%8B-103-blue)
[![Версия](https://img.shields.io/badge/%D0%B2%D0%B5%D1%80%D1%81%D0%B8%D1%8F-v0.2.0-blue)](https://github.com/gleb-khryapin/up-mdk-02.02-Ivanov-Khryaping/releases)
![Python](https://img.shields.io/badge/Python-3.13-3776AB?logo=python&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)

Учебная практика по МДК 02.02 «Инструментальные средства разработки программных модулей».
Тема 3: модуль управления задачами (Kanban-доска) для студенческой команды.

![Доска команды](docs/screenshots/board.png)

## Команда

| Участник | Роль |
|---|---|
| Хряпин Г. С. | тимлид, тестировщик |
| Иванов В. В. | разработчик |

Задачи команды: [Kanban-доска проекта](https://github.com/users/gleb-khryapin/projects/4)
(Backlog → Ready → In Progress → Code Review → QA → Done).

## Возможности

- регистрация и вход по JWT, роли тимлида и разработчика;
- доска с пятью колонками: бэклог, к выполнению, в работе, на проверке, готово;
- перетаскивание карточек мышью с оптимистичным интерфейсом: карточка встаёт на место сразу,
  при ошибке сервера возвращается обратно;
- ограничение на количество задач в колонке «В работе» (не более трёх);
- приоритет, оценка в часах, исполнитель, ветка Git, метки и срок у каждой задачи;
- фильтры по исполнителю, метке и сроку (просрочено, сегодня, на неделе, без срока);
- журнал действий: кто, когда и куда перенёс задачу, что изменил; история отдельной задачи
  и общий журнал доски;
- обновление доски в реальном времени через WebSocket: изменения напарника видны без
  перезагрузки страницы, в шапке показано, сколько участников в сети;
- разграничение прав: разработчик не может создавать доски, назначать задачи другим и удалять карточки.

## Скриншоты

| | |
|---|---|
| ![Вход](docs/screenshots/login.png) Вход в систему | ![Изменения напарника](docs/screenshots/realtime.png) Изменение тимлида пришло разработчику без перезагрузки |
| ![Фильтр просроченных](docs/screenshots/filter-overdue.png) Фильтр «просрочено» | ![Фильтр по метке](docs/screenshots/filter-label.png) Фильтр по метке `#api` |
| ![Окно задачи](docs/screenshots/task-edit.png) Окно задачи: метки и срок | ![История задачи](docs/screenshots/task-history.png) Вкладка «История» |
| ![Журнал](docs/screenshots/journal.png) Журнал действий по доске | ![Лимит колонки](docs/screenshots/wip-limit.png) Перенос сверх лимита отклонён |

## Стек и обоснование выбора

| Слой | Технология | Почему выбрана |
|---|---|---|
| Серверная часть | FastAPI | Автоматическая документация API (Swagger) упрощает тестирование, проверка входных данных через Pydantic отсекает некорректные запросы до бизнес-логики, встроенная поддержка WebSocket |
| Работа с базой | SQLAlchemy 2.0 | Позволяет сменить СУБД правкой одной строки в настройках |
| База данных | SQLite | Не требует установки сервера: напарник клонирует репозиторий и сразу запускает проект. Переход на MySQL описан в `docs/setup.md` |
| Авторизация | JWT + bcrypt | Токен содержит роль, поэтому сервер проверяет права без обращения к базе; пароли хранятся только в виде хеша |
| Интерфейс | React 19 + TypeScript | Типизация ловит ошибки до запуска, что сокращает число дефектов |
| Сборка | Vite | Мгновенная пересборка при правке кода |
| Стили | Tailwind CSS | Вёрстка в разметке без отдельных CSS-файлов и конфликтов имён |
| Перетаскивание | dnd-kit | Современная библиотека с поддержкой мыши и клавиатуры |
| Тесты | pytest, Vitest | 73 проверки серверной части и 30 проверок интерфейса |
| Качество кода | ruff, oxlint, Prettier, pre-commit | Единый стиль, проверка в CI и перед коммитом |

## Архитектура

```mermaid
flowchart LR
    U1(["Тимлид"])
    U2(["Разработчик"])

    subgraph Браузер
        R["React + TypeScript<br/>Vite, Tailwind, dnd-kit"]
    end

    subgraph Сервер
        A["FastAPI<br/>маршруты и проверка прав"]
        S["Правила доски<br/>лимиты, порядок, фильтры"]
        J["Журнал действий<br/>task_events"]
        H["BoardHub<br/>рассылка событий"]
        M["SQLAlchemy<br/>модели данных"]
    end

    DB[("SQLite<br/>teamboard.db")]

    U1 --> R
    U2 --> R
    R -->|"HTTP, JSON, токен JWT"| A
    H -.->|"WebSocket: task_changed, presence"| R
    A --> S
    A --> J
    A -->|"после записи в базу"| H
    S --> M
    J --> M
    M --> DB
```

Интерфейс и сервер разделены: сервер отдаёт только данные в формате JSON,
поэтому к нему можно подключить и мобильное приложение. Проверка прав
выполняется на сервере, интерфейс лишь скрывает недоступные действия.
После каждого изменения задачи сервер записывает событие в журнал и рассылает
уведомление всем, у кого открыта эта доска.

## Примеры работы с API

Вход и получение токена:

```bash
curl -X POST http://127.0.0.1:8000/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email": "lead@teamboard.ru", "password": "lead12345"}'
```

```json
{
  "access_token": "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...",
  "token_type": "bearer",
  "user": { "id": 1, "full_name": "Хряпин Г. С.", "role": "lead" }
}
```

Создание задачи с метками и сроком:

```bash
curl -X POST http://127.0.0.1:8000/api/boards/1/tasks \
  -H "Authorization: Bearer <токен>" \
  -H "Content-Type: application/json" \
  -d '{"title": "Write API tests", "priority": "high", "labels": ["api", "tests"], "due_date": "2026-12-05"}'
```

Перенос карточки в колонку «В работе» перед задачей 12:

```bash
curl -X PATCH http://127.0.0.1:8000/api/boards/1/tasks/7/move \
  -H "Authorization: Bearer <токен>" \
  -H "Content-Type: application/json" \
  -d '{"status": "in_progress", "before_id": 12}'
```

При попытке перенести четвёртую задачу в колонку «В работе» сервер ответит
`409 Conflict` с описанием причины - это защита от распыления команды.

Просроченные задачи с меткой `api` и история задачи:

```bash
curl "http://127.0.0.1:8000/api/boards/1?label=api&due=overdue" -H "Authorization: Bearer <токен>"
curl  http://127.0.0.1:8000/api/boards/1/tasks/7/history       -H "Authorization: Bearer <токен>"
```

Подписка на изменения доски (WebSocket):

```
ws://127.0.0.1:8000/ws/boards/1?token=<токен>

← {"type": "presence", "online": 2}
← {"type": "task_changed", "action": "moved", "task_id": 7, "user_id": 2, "client_id": "5f0c…"}
```

Полное описание эндпоинтов: `docs/api.md` и автоматическая документация
по адресу `http://127.0.0.1:8000/docs`.

## Структура проекта

```
up-mdk-02.02-Ivanov-Khryaping/
├── .github/
│   ├── workflows/ci.yml    конвейер: стиль, форматирование, тесты, сборка
│   └── ISSUE_TEMPLATE/     шаблоны bug report и feature request
├── src/
│   ├── backend/            серверная часть на FastAPI
│   │   ├── app/
│   │   │   ├── api/        эндпоинты, проверка прав, WebSocket
│   │   │   ├── core/       настройки, база, JWT, рассылка событий, обновление схемы
│   │   │   ├── models/     таблицы базы данных
│   │   │   ├── schemas/    проверка входных и выходных данных
│   │   │   └── services/   правила колонок, фильтры, журнал действий
│   │   └── seed.py         наполнение демонстрационными данными
│   └── frontend/           интерфейс на React
├── tests/
│   ├── backend/            тесты API, правил доски, журнала, фильтров, WebSocket
│   └── frontend/           тесты компонентов и логики интерфейса
├── docs/                   документация, UML-диаграммы, скриншоты
├── CHANGELOG.md            история версий (Keep a Changelog)
└── README.md
```

## Быстрый старт

```bash
# серверная часть
cd src/backend
python -m venv .venv
.venv\Scripts\activate
pip install -r requirements.txt
copy .env.example .env
python seed.py
python -m uvicorn app.main:app --reload --port 8000

# интерфейс (отдельное окно терминала, из корня проекта)
npm install
npm run dev
```

Интерфейс: `http://localhost:5173`
Документация API: `http://127.0.0.1:8000/docs`

Учётные записи: `lead@teamboard.ru / lead12345`, `dev@teamboard.ru / dev12345`.
Чтобы увидеть обновления в реальном времени, откройте доску в двух окнах под разными учётными записями.

База, созданная версией v0.1.0, обновляется автоматически при запуске сервера.
Подробнее - в `docs/setup.md`.

## Проверка качества

```bash
src\backend\.venv\Scripts\python -m ruff check .     # стиль кода
src\backend\.venv\Scripts\python -m pytest --cov     # тесты и покрытие
npm run lint --workspace frontend                    # стиль интерфейса
npm test                                             # тесты компонентов
npm run build                                        # сборка
```

Те же шаги выполняются автоматически в CI при каждом pull request,
слить изменения в `main` без зелёного CI нельзя.

Проверки перед коммитом включаются один раз:

```bash
pip install -r requirements-dev.txt
pre-commit install
```

## Процесс разработки

- ветка `main` защищена: прямой пуш запрещён, слияние только через pull request
  после зелёного CI и закрытия всех замечаний ревью;
- задача берётся с доски, ветка называется `feature/ISSUE-ID-short-name`;
- pull request оформляется по шаблону со ссылкой `Closes #N`;
- ревьюер оставляет замечания, разработчик вносит правки, ревьюер проверяет и закрывает обсуждения;
- после слияния задача проходит ручную проверку по чек-листу (`docs/qa-checklist.md`) и уходит в Done.

## Документация

| Документ | Содержание |
|---|---|
| `docs/analysis.md` | анализ предметной области, ER-диаграмма, UML, нефункциональные требования |
| `docs/setup.md` | установка, запуск, переход на MySQL |
| `docs/api.md` | эндпоинты, фильтры, журнал, WebSocket, коды ошибок |
| `docs/backlog.md` | бэклог, соглашения о ветках и коммитах |
| `docs/testing.md` | план автоматического тестирования |
| `docs/qa-checklist.md` | чек-лист ручного тестирования, 19 сценариев, найденные дефекты |
| `docs/retrospective.md` | итоги спринтов |
| `docs/github-setup.md` | настройка репозитория, доски и защиты веток |
| `CHANGELOG.md` | история версий |
