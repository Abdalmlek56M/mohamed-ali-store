import { unwrap, type Schemas } from "@mas/api-client";
import { browserApi } from "@/lib/api/browser";
import { required } from "@/lib/api/required";

export type SupplierListItem = Schemas["SellerListItem"];
export type SupplierSummaryPage = Schemas["SellerSummaryPage"];
export type SupplierProfile = Schemas["SellerProfileView"];

const api = () => browserApi();
const PAGE_SIZE = 25;

export const fetchSuppliersSummary = (query: { q?: string; kind?: string; owed?: boolean; page: number }) =>
  required(
    unwrap(
      api().GET("/api/v1/admin/purchasing/sellers/summary", {
        params: {
          query: {
            q: query.q || undefined,
            kind: query.kind || undefined,
            owed: query.owed || undefined,
            page: query.page,
            pageSize: PAGE_SIZE
          }
        }
      })
    )
  );

export const fetchSupplierProfile = (id: string) =>
  required(unwrap(api().GET("/api/v1/admin/purchasing/sellers/{id}/profile", { params: { path: { id } } })));
