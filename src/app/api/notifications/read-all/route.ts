import { notificationHTTP } from "@/server/notification-http";
export async function POST(r: Request) {
  return notificationHTTP(r, "readAll");
}
