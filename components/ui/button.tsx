import * as React from "react";
type Props = React.ButtonHTMLAttributes<HTMLButtonElement> & { children?: React.ReactNode };
export function Button({ children, ...props }: Props) {
  return <button {...props} style={{padding:"8px 12px", borderRadius:8, border:"1px solid #ccc"}}>{children}</button>;
}
export default Button;
