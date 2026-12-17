import { CONTACT } from "./contact.ts";

export type TermsLang = "vi" | "en";

export interface TermsSection {
  id: string;
  num: string;
  title: string;
  body: string[];
}

export interface TermsContent {
  heroLabel: string;
  heroTitle: string;
  heroSubtitle: string;
  summaryBadge: string;
  summaryTitle: string;
  summary: string[];
  tocTitle: string;
  sections: TermsSection[];
  contactTitle: string;
  contactDescription: string;
  contactCta: string;
  officeAddress: string;
}

export const OFFICE_ADDRESS: Record<TermsLang, string> = {
  vi: "Số 1B, Đường số 30, KP 27, P. An Khánh, TP.HCM",
  en: "1B Street No. 30, KP 27, An Khanh Ward, Ho Chi Minh City",
};

const TERMS_CONTENT: Record<TermsLang, TermsContent> = {
  vi: {
    heroLabel: "PHÁP LÝ & QUY ĐỊNH",
    heroTitle: "Điều khoản sử dụng",
    heroSubtitle:
      "Quy định về việc truy cập website gtsol.vn, tham khảo thông tin thiết bị, dịch vụ kỹ thuật và gửi yêu cầu tư vấn tới GreenTech Solution.",
    summaryBadge: "TÓM TẮT NHANH",
    summaryTitle: "5 điểm chính bạn cần biết",
    summary: [
      "Website cung cấp thông tin dịch vụ & catalog — không bán hàng hoặc thanh toán trực tuyến.",
      "Giá sản phẩm và thông số hiệu suất chỉ mang tính tham khảo trước khi khảo sát thực tế.",
      "Mọi cam kết thi công EPC, O&M, TDD hoặc mua bán chỉ có hiệu lực khi ký hợp đồng riêng.",
      "Sản phẩm Chemitek và thiết bị PV cần sử dụng đúng hướng dẫn kỹ thuật của nhà sản xuất.",
      "Nội dung thuộc GreenTech Solution; điều chỉnh theo pháp luật Việt Nam (TP.HCM).",
    ],
    tocTitle: "Mục lục điều khoản",
    sections: [
      {
        id: "scope",
        num: "01",
        title: "Phạm vi áp dụng & Chấp thuận",
        body: [
          "Bằng việc truy cập và sử dụng website gtsol.vn, bạn đồng ý tuân thủ các Điều khoản sử dụng này cùng các thông báo pháp lý liên quan do GreenTech Solution công bố.",
          "Website đóng vai trò cổng thông tin giới thiệu năng lực kỹ thuật (EPC, O&M, TDD), giải pháp điện mặt trời – BESS, danh mục thiết bị, dòng hóa chất Chemitek và kênh tiếp nhận yêu cầu tư vấn. Website không thực hiện giao dịch đặt mua hay thanh toán trực tuyến.",
        ],
      },
      {
        id: "quotes",
        num: "02",
        title: "Giá tham khảo & Báo giá chính thức",
        body: [
          "Mọi mức giá hiển thị tại mục Sản phẩm hoặc trong tài liệu giới thiệu chỉ mang tính tham khảo tại thời điểm cập nhật, chưa bao gồm chi phí khảo sát, vận chuyển, thi công hoặc thuế theo cấu hình dự án thực tế.",
          "Thông tin trên website không cấu thành đề nghị giao kết hợp đồng. Mọi cam kết thương mại, tiến độ, phạm vi công việc và thanh toán chỉ có giá trị pháp lý khi được thể hiện bằng Báo giá chính thức hoặc Hợp đồng ký kết giữa GreenTech Solution và khách hàng.",
        ],
      },
      {
        id: "technical",
        num: "03",
        title: "Thông số kỹ thuật & Tư vấn ban đầu",
        body: [
          "Các chỉ số về sản lượng điện, tỷ lệ tiết kiệm nước hoặc mức tăng hiệu suất (như thông số từ nhà sản xuất Chemitek hay cấu hình hệ thống mẫu) được công bố dựa trên điều kiện tiêu chuẩn hoặc dữ liệu tham chiếu của hãng.",
          "Kết quả vận hành thực tế phụ thuộc vào hiện trạng mái, bức xạ, lưới điện và điều kiện môi trường. Các trao đổi tư vấn ban đầu qua form liên hệ hoặc điện thoại không thay thế cho hồ sơ khảo sát hiện trường và thiết kế kỹ thuật chi tiết.",
        ],
      },
      {
        id: "warranty",
        num: "04",
        title: "Thiết bị, Hóa chất Chemitek & Bảo hành",
        body: [
          "Thiết bị điện mặt trời, inverter, pin lưu trữ và hóa chất vệ sinh/phủ bảo vệ Chemitek phải được lắp đặt và sử dụng đúng theo tài liệu kỹ thuật (datasheet/MSDS) và khuyến nghị an toàn của nhà sản xuất.",
          "Chính sách bảo hành thiết bị hoặc bảo hành công trình được áp dụng theo phiếu bảo hành của nhà sản xuất hoặc điều khoản bảo hành ghi nhận trong từng hợp đồng EPC/O&M/cung cấp cụ thể.",
        ],
      },
      {
        id: "ip",
        num: "05",
        title: "Quyền sở hữu trí tuệ",
        body: [
          "Toàn bộ nội dung văn bản, bố cục, hình ảnh dự án, tài liệu kỹ thuật và thương hiệu GreenTech Solution trên website thuộc quyền sở hữu hoặc quyền sử dụng hợp pháp của GreenTech Solution.",
          "Tên gọi, logo và chứng nhận của các đối tác và nhà sản xuất (bao gồm nhưng không giới hạn ở Chemitek, FoxESS và các hãng thiết bị được liệt kê) thuộc quyền sở hữu của các chủ thể tương ứng. Nghiêm cấm sao chép, chỉnh sửa hoặc khai thác nội dung cho mục đích thương mại khi chưa có chấp thuận bằng văn bản.",
        ],
      },
      {
        id: "conduct",
        num: "06",
        title: "Hành vi sử dụng hợp lệ & Biểu mẫu tư vấn",
        body: [
          "Khi gửi yêu cầu qua trang Liên hệ hoặc hộp thoại tư vấn sản phẩm, bạn cam kết cung cấp thông tin chính xác, không mạo danh tổ chức/cá nhân khác và không gửi nội dung quảng cáo rác hoặc mã độc.",
          "Nghiêm cấm mọi hành vi can thiệp trái phép vào hệ thống máy chủ, thu thập dữ liệu tự động (scraping) hàng loạt hoặc gây quá tải hạ tầng của website.",
        ],
      },
      {
        id: "liability",
        num: "07",
        title: "Giới hạn trách nhiệm & Liên kết ngoài",
        body: [
          "GreenTech Solution nỗ lực duy trì website hoạt động ổn định và cập nhật thông tin chính xác, nhưng không bảo đảm website luôn không bị gián đoạn do bảo trì, sự cố mạng hoặc nguyên nhân bất khả kháng.",
          "Website có thể chứa liên kết tới trang của bên thứ ba (như Facebook, bản đồ hoặc tài liệu hãng). Chúng tôi không kiểm soát và không chịu trách nhiệm về nội dung hay chính sách của các website bên ngoài đó.",
        ],
      },
      {
        id: "law",
        num: "08",
        title: "Luật áp dụng, Sửa đổi & Thông tin liên hệ",
        body: [
          "Các Điều khoản này được giải thích và điều chỉnh theo pháp luật nước Cộng hòa Xã hội Chủ nghĩa Việt Nam. Mọi tranh chấp phát sinh liên quan đến việc sử dụng website sẽ được ưu tiên thương lượng; nếu không đạt thỏa thuận sẽ đưa ra cơ quan có thẩm quyền tại TP. Hồ Chí Minh.",
          `GreenTech Solution có quyền cập nhật nội dung Điều khoản khi cần thiết và công bố phiên bản mới trên trang này. Mọi câu hỏi xin gửi về ${CONTACT.email}, điện thoại ${CONTACT.phone}, hoặc địa chỉ: ${OFFICE_ADDRESS.vi}.`,
        ],
      },
    ],
    contactTitle: "Thắc mắc về điều khoản?",
    contactDescription:
      "Liên hệ trực tiếp đội ngũ GreenTech Solution nếu bạn cần làm rõ nội dung điều khoản hoặc báo giá dự án cụ thể.",
    contactCta: "Đến trang Liên hệ →",
    officeAddress: OFFICE_ADDRESS.vi,
  },
  en: {
    heroLabel: "LEGAL & TERMS",
    heroTitle: "Terms of Use",
    heroSubtitle:
      "Terms governing access to gtsol.vn, reference equipment and service information, and consultation inquiries submitted to GreenTech Solution.",
    summaryBadge: "QUICK SUMMARY",
    summaryTitle: "5 Key Points",
    summary: [
      "Informational & catalog website only — no online checkout or direct payment.",
      "Listed product prices and performance figures are indicative prior to site survey.",
      "EPC, O&M, TDD, and supply commitments take legal effect only via signed contracts.",
      "Chemitek chemicals and PV equipment must be used per manufacturer datasheets.",
      "Content belongs to GreenTech Solution; governed by the laws of Vietnam (HCMC).",
    ],
    tocTitle: "On This Page",
    sections: [
      {
        id: "scope",
        num: "01",
        title: "Scope & Acceptance",
        body: [
          "By accessing and using gtsol.vn, you agree to comply with these Terms of Use and related legal notices published by GreenTech Solution.",
          "This website serves as an informational showcase for engineering services (EPC, O&M, TDD), solar and BESS solutions, an equipment catalog, Chemitek solar chemicals, and inquiry forms. It does not process online orders or payments.",
        ],
      },
      {
        id: "quotes",
        num: "02",
        title: "Indicative Pricing & Official Quotations",
        body: [
          "All prices shown in the Products catalog or service materials are indicative at the time of publication and exclude site survey, logistics, installation, or applicable taxes for specific project configurations.",
          "Website content does not constitute a binding offer. Commercial terms, schedules, scope of work, and payment terms become binding only upon an official written Quotation or Contract executed between GreenTech Solution and the client.",
        ],
      },
      {
        id: "technical",
        num: "03",
        title: "Technical Specifications & Preliminary Advice",
        body: [
          "Performance figures such as energy yield, water savings, or output gains (including manufacturer references such as Chemitek) are based on standard test conditions or vendor reference data.",
          "Actual results depend on site layout, irradiance, grid conditions, and operating environment. Preliminary advice via contact forms or phone does not replace an on-site survey and detailed engineering design.",
        ],
      },
      {
        id: "warranty",
        num: "04",
        title: "Equipment, Chemitek & Warranty",
        body: [
          "Solar modules, inverters, battery storage systems, and Chemitek cleaning/coating chemicals must be installed and applied strictly in accordance with manufacturer datasheets, safety data sheets (MSDS), and guidelines.",
          "Equipment and workmanship warranties are governed exclusively by the respective manufacturer warranty policy or the specific EPC/O&M/supply contract.",
        ],
      },
      {
        id: "ip",
        num: "05",
        title: "Intellectual Property",
        body: [
          "All text, layout, technical materials, imagery, and the GreenTech Solution brand on this website are owned by or licensed to GreenTech Solution.",
          "Partner and manufacturer trademarks, logos, and certifications (including Chemitek, FoxESS, and listed equipment brands) remain the property of their respective owners. Commercial reproduction without prior written consent is prohibited.",
        ],
      },
      {
        id: "conduct",
        num: "06",
        title: "Acceptable Use & Inquiry Forms",
        body: [
          "When submitting inquiries via the Contact page or product consultation modals, you agree to provide accurate details, refrain from impersonation, and not transmit spam or malicious payloads.",
          "Unauthorized server access, automated bulk scraping, or actions intended to disrupt website availability are strictly prohibited.",
        ],
      },
      {
        id: "liability",
        num: "07",
        title: "Limitation of Liability & External Links",
        body: [
          "GreenTech Solution strives to keep website information accurate and accessible, but does not warrant uninterrupted availability against maintenance, network outages, or force majeure events.",
          "This website may contain links to third-party platforms (such as Facebook, maps, or vendor sites). We do not control and are not responsible for their content or policies.",
        ],
      },
      {
        id: "law",
        num: "08",
        title: "Governing Law, Updates & Contact",
        body: [
          "These Terms are governed by the laws of the Socialist Republic of Vietnam. Any dispute arising from website use shall first be resolved amicably, and failing that, submitted to competent authorities in Ho Chi Minh City.",
          `GreenTech Solution may update these Terms from time to time by posting the revised version on this page. Contact: ${CONTACT.email} | ${CONTACT.phone} | ${OFFICE_ADDRESS.en}.`,
        ],
      },
    ],
    contactTitle: "Questions about these terms?",
    contactDescription:
      "Reach out directly to GreenTech Solution if you need clarification on these terms or an official project quotation.",
    contactCta: "Go to Contact →",
    officeAddress: OFFICE_ADDRESS.en,
  },
};

/** Return localized terms content, defaulting to Vietnamese for unknown locales. */
export function getTermsContent(lang: string): TermsContent {
  return lang === "en" ? TERMS_CONTENT.en : TERMS_CONTENT.vi;
}
