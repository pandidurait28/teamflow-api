import { Request, Response } from "express";
import * as overviewService from "@/modules/overview/overview.service";
import { WorkspaceParam } from "@/modules/project/project.schema";
import { MyTasksQuery, SearchQuery, SummaryQuery } from "@/modules/overview/overview.schema";

// my tasks
export async function listMyTasks(req: Request<WorkspaceParam>, res: Response) {
  const query = req.query as unknown as MyTasksQuery;
  res.status(200).json(await overviewService.listMyTasks(req.access!, query));
}

// search
export async function search(req: Request<WorkspaceParam>, res: Response) {
  const { q } = req.query as unknown as SearchQuery;
  res.status(200).json(await overviewService.search(req.access!, q));
}

// dashboard summary
export async function getSummary(req: Request<WorkspaceParam>, res: Response) {
  const { today } = req.query as unknown as SummaryQuery;
  res.status(200).json(await overviewService.getSummary(req.access!, today));
}
