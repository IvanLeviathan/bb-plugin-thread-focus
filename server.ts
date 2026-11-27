import type { BbPluginApi } from "@get-bb/plugin-sdk";

import { z } from "zod";
import { parseProjectFolders } from "./project-folders";

function toggle(label: string, description: string) {
  return { type: "boolean" as const, label, description, default: true };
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
    showWaitingSection: toggle("Секция «Нужно ваше действие»", "Поднимать треды с вопросами и запросами подтверждения."),
    showRunningSection: toggle("Секция «В работе»", "Поднимать треды, в которых продолжается работа."),
    showCompletedSection: toggle("Секция «Завершённые»", "Поднимать треды с непрочитанными результатами."),
    showProjectMonograms: toggle("Монограммы проектов и групп", "Показывать цветные инициалы в боковом списке и поиске."),
    showMessageAge: toggle("Время с последнего сообщения", "Показывать рядом с тредом время с последнего сообщения и точную дату в подсказке."),
    showPinnedProjectNames: toggle("Проект под закреплённым тредом", "Показывать название проекта под заголовком в списке закреплённых."),
    colorNativeStatuses: toggle("Цветные индикаторы в обычном списке", "Выделять работающие треды зелёным, а ожидающие ответа — жёлтым."),
    useSidebarSpacing: toggle("Отступы тредов и разделители проектов", "Добавлять отступы строкам тредов и разделять проекты линиями."),
  });
}
