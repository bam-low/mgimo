export const platform = {
  name: "Кампус",
  description: "Расписание, успеваемость и связь с деканатом.",
  status: "Технический фундамент",
} as const;

export const platformMetadata = {
  title: platform.name,
  description: platform.description,
  // Установка на главный экран iPhone: без адресной строки, со своим названием.
  appleWebApp: { capable: true, title: platform.name, statusBarStyle: "default" as const },
};
