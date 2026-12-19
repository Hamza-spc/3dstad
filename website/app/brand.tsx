import { mediaUrl } from "../lib/media";

export default function Brand() {
  return (
    <span className="wcBrand" dir="ltr">
      <img src={mediaUrl("/morocco-192.webp")} width={44} height={44} alt="" />
      <span>
        WC 2030 <b>MOROCCO</b>
      </span>
    </span>
  );
}
