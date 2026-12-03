import type { ReactNode } from "react";

interface Props {
  mobileList: ReactNode;
  detail: ReactNode;
  desktopList: ReactNode;
}

/** Скелет (PR-A, S): без поведінки. */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export default function CheckLayout(_props: Props) {
  return <div />;
}
