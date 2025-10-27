import * as React from "react";
type Props = React.InputHTMLAttributes<HTMLInputElement>;
export function Input(props: Props) {
  return <input {...props} style={{padding:"8px 10px", borderRadius:8, border:"1px solid #ccc"}}/>;
}
export default Input;
