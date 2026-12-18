import type { BbPluginApi } from "@get-bb/plugin-sdk";

import { z } from "zod";
import { parseProjectFolders } from "./project-folders";

function toggle(label: string, description: string, defaultValue = true) {
  return { type: "boolean" as const, label, description, default: defaultValue };
}

export default function threadFocus(bb: BbPluginApi) {
  bb.settings.define({
    showSearch: toggle("Поиск проектов и тредов", "Показывать поле поиска над боковым списком."),
    showProjectFolders: toggle("Объединять проекты в группы", "Показывать группы, метки окружений и кнопку редактора групп."),
    projectFolders: {
      type: "string",
      label: "Группы проектов",
      description: "Одна группа на строку. Например: Портал | dev.example.com: Dev | portal.example.com: Prod. Метки после двоеточия можно опустить.",
      default: "",
      experimental_multiline: true,
      experimental_schema: z.string().max(8000).refine(
        value => parseProjectFolders(value) !== null,
        "Укажите название группы и хотя бы один проект через |. Названия групп и проекты не должны повторяться.",
      ),
    },
    projectThreadLimit: {
      type: "number",
      label: "Лимит тредов на проект",
      description: "Сколько тредов показывать в проекте до кнопки «Показать ещё» (1–20).",
      default: 3,
      experimental_schema: z.number().int().min(1).max(20),
    },
    staleAfterDays: {
      type: "number",
      label: "Возраст старых тредов (дней)",
      description: "После скольких дней без сообщений тред считается старым (1–365).",
      default: 7,
      experimental_schema: z.number().int().min(1).max(365),
    },
    dimStaleThreads: toggle("Приглушать старые треды", "Делать старые треды и их метки времени визуально спокойнее, а свежие (<24ч) подсвечивать."),
    collapseStaleThreads: toggle("Сворачивать старые треды", "Прятать старые треды под кнопку «Старые (N)» / «Показать ещё (N)», чтобы список не превращался в полотно."),
    hideEmptyFolderProjects: toggle("Скрывать «No threads» в группах", "Убирать пустые заглушки у проектов внутри сгруппированных папок."),
    showCollapsedCounts: toggle("Счётчики тредов на группах", "Показывать количество тредов рядом с заголовками групп и проектов."),
    accordionFolders: toggle("Режим аккордеона для групп", "При раскрытии одной группы автоматически сворачивать остальные.", false),
    compactSidebar: toggle("Компактный режим строк", "Уменьшать вертикальные отступы строк тредов для большей плотности."),
    showWaitingSection: toggle("Секция «Нужно ваше действие»", "Поднимать треды с вопросами и запросами подтверждения."),
    showRunningSection: toggle("Секция «В работе»", "Поднимать треды, в которых продолжается работа."),
    showCompletedSection: toggle("Секция «Завершённые»", "Поднимать треды с непрочитанными результатами."),
    showProjectMonograms: toggle("Монограммы проектов и групп", "Показывать метки проектов в боковом списке и поиске."),
    projectMarkStyle: {
      type: "select",
      label: "Стиль метки проекта",
      description: "Как отображать метку рядом с названием проекта: точка по состоянию, цветная точка, тихая монограмма, яркая монограмма или скрыть.",
      options: ["dot-status", "dot-hash", "subtle-monogram", "monogram", "none"],
      experimental_optionLabels: {
        "dot-status": "Точка по состоянию (жёлтая / зелёная / серая)",
        "dot-hash": "Цветная точка по названию",
        "subtle-monogram": "Тихая монограмма",
        "monogram": "Цветная монограмма",
        "none": "Без метки",
      },
      default: "dot-status",
    },
    calmProjectCounts: toggle("Спокойные счётчики на проектах", "Убирать яркую подложку со счётчиков внутри проектов, оставляя акцент на заголовках групп."),
    dimEmptyProjects: toggle("Приглушать пустые проекты", "Делать названия проектов без тредов слегка тусклее."),
    showMessageAge: toggle("Время с последнего сообщения", "Показывать рядом с тредом время с последнего сообщения и точную дату в подсказке."),
    showPinnedProjectNames: toggle("Проект под закреплённым тредом", "Показывать название проекта под заголовком в списке закреплённых."),
    colorNativeStatuses: toggle("Цветные индикаторы в обычном списке", "Выделять работающие треды зелёным, а ожидающие ответа — жёлтым."),
    useSidebarSpacing: toggle("Отступы тредов и разделители проектов", "Добавлять отступы строкам тредов и разделять проекты линиями."),
  });
}
