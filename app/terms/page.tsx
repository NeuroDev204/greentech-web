import type { Metadata } from "next";
import TermsContent from "@/components/terms/TermsContent";

export const metadata: Metadata = {
  title: "Điều khoản sử dụng",
  description:
    "Điều khoản sử dụng website gtsol.vn, thông tin tham khảo và yêu cầu tư vấn của GreenTech Solution.",
};

export default function TermsPage() {
  return <TermsContent />;
}
