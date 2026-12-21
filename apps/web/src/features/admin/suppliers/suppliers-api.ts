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

export async function personCandidates(id: string, linked: boolean, signal: AbortSignal) {
  const report = await required(unwrap(api().GET("/api/v1/admin/purchasing/sellers/person-link-candidates", {
    params: { query: { sellerId: id, includeLinked: linked, page: 1, pageSize: 1 } }, signal
  })));
  return report.items.find(item => item.sellerId === id);
}

export const linkPerson = (seller: Schemas["SellerView"], personId: string | null) =>
  required(unwrap(api().POST("/api/v1/admin/purchasing/sellers/{id}/link-person", {
    params: { path: { id: seller.id } }, body: { rowVersion: seller.rowVersion, personId, createNewPerson: personId === null }
  })));

export const unlinkPerson = (seller: Schemas["SellerView"]) =>
  required(unwrap(api().POST("/api/v1/admin/purchasing/sellers/{id}/unlink-person", {
    params: { path: { id: seller.id } }, body: { rowVersion: seller.rowVersion }
  })));
