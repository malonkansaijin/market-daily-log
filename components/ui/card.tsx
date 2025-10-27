import * as React from "react";
export function Card({children}:{children?:React.ReactNode}) {
  return <div style={{border:"1px solid #ddd", borderRadius:12, padding:16, marginBottom:12}}>{children}</div>;
}
export function CardContent({children}:{children?:React.ReactNode}) { return <div>{children}</div>; }
