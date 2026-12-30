import { Request, Response } from "express";
import * as notificationService from "@/modules/notification/notification.service";
import { ListNotificationsQuery, NotificationParam } from "@/modules/notification/notification.schema";

export async function listNotifications(req: Request, res: Response) {
  const query = req.query as unknown as ListNotificationsQuery;
  res.status(200).json(await notificationService.listNotifications(req.user!.userId, query));
}

export async function countUnread(req: Request, res: Response) {
  res.status(200).json(await notificationService.countUnread(req.user!.userId));
}

export async function markRead(req: Request<NotificationParam>, res: Response) {
  await notificationService.markRead(req.user!.userId, req.params.notificationId);
  res.status(204).send();
}

export async function markAllRead(req: Request, res: Response) {
  await notificationService.markAllRead(req.user!.userId);
  res.status(204).send();
}
