"use client";
import type { ComponentProps } from "react";

/** Список, который сразу отправляет свою форму при выборе (кнопка остаётся для работы без скриптов). */
export function AutoSubmitSelect(props: ComponentProps<"select">) {
  return (
    <select
      {...props}
      onChange={(e) => {
        props.onChange?.(e);
        if (e.currentTarget.value) e.currentTarget.form?.requestSubmit();
      }}
    />
  );
}
