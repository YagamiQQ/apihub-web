# Tasks: party-masking-rusprofile

- [x] 1.1 [party] `SectionAccessRs.masked_fields` + `PartyCheckService`:
  маскированные поля для всех locked PRO-секций (без реальных значений,
  контакты в формате, подписи), тесты контракта/отсутствия утечек.
  **Агент:** masking-backend-agent (ветка `party-masking-rusprofile`, коммит `b0a6bd3`; ACCEPT приёмочного агента, тесты 1007/0/0/2).
- [x] 2.1 [web] Компонент маскированных полей + tooltip по hover/focus
  «Доступно в полной версии. Нажмите, чтобы подключить.» + модальное окно
  подключения PRO (Escape/клик вне/клавиатура/мобильный tap/reduced-motion);
  интеграция во все закрытые секции карточки; fallback на PartyPaywallCard.
  **Агент:** masking-web-agent (ветка `party-masking-rusprofile-web`).
- [ ] 3.1 [platform/web] Сборка, скриншоты, проверка отсутствия реальных
  значений в бесплатном ответе/HTML; обновить evidence и tasks.
