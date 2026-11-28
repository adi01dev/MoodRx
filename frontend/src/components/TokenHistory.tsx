import { useEffect, useState, useCallback } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api";
import { ArrowUpRight, ArrowDownRight, Clock } from "lucide-react";

interface MoodTransactionItem {
  _id: string;
  id?: string;
  amount: number;
  type: "EARN" | "REDEEM";
  source:
    | "JOURNAL_DAILY"
    | "MEDITATION"
    | "WELLNESS_GAME"
    | "STREAK_5_DAY"
    | "STREAK_10_DAY"
    | "RECOMMENDATION_ACTIVITY"
    | "REWARD_REDEMPTION";
  description: string;
  createdAt: string;
}

interface TokenHistoryProps {
  refreshTrigger?: number;
  filterType?: "ALL" | "EARN" | "REDEEM";
  title?: string;
}

export function TokenHistory({
  refreshTrigger = 0,
  filterType = "ALL",
  title = "MoodCoins History",
}: TokenHistoryProps) {
  const [loading, setLoading] = useState(true);
  const [transactions, setTransactions] = useState<MoodTransactionItem[]>([]);

  const fetchTransactionHistory = useCallback(async () => {
    try {
      setLoading(true);
      const query = filterType === "ALL" ? "" : `?type=${filterType}`;
      const response = await api.get(`/rewards/transactions${query}`);
      setTransactions(response.data.transactions || []);
    } catch (error) {
      console.error("Error fetching MoodCoins history:", error);
    } finally {
      setLoading(false);
    }
  }, [filterType]);

  useEffect(() => {
    fetchTransactionHistory();
  }, [fetchTransactionHistory, refreshTrigger]);

  useEffect(() => {
    const handleUpdated = () => {
      fetchTransactionHistory();
    };
    window.addEventListener("moodcoins:updated", handleUpdated);
    return () => window.removeEventListener("moodcoins:updated", handleUpdated);
  }, [fetchTransactionHistory]);

  const getSourceLabel = (source: string) => {
    switch (source) {
      case "JOURNAL_DAILY":
        return "Daily Journal";
      case "MEDITATION":
        return "Meditation";
      case "WELLNESS_GAME":
        return "Wellness Game";
      case "STREAK_5_DAY":
        return "5-Day Streak Bonus";
      case "STREAK_10_DAY":
        return "10-Day Streak Bonus";
      case "RECOMMENDATION_ACTIVITY":
        return "Wellness Activity";
      case "REWARD_REDEMPTION":
        return "Reward Redemption";
      default:
        return source;
    }
  };

  if (loading) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex justify-center py-8">
            <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-wellness-yellow"></div>
          </div>
        </CardContent>
      </Card>
    );
  }

  if (transactions.length === 0) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-center text-gray-500 py-6">
            No MoodCoins transactions yet. Complete a journal entry, wellness game, or check-in streak to earn MC!
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-4">
          {transactions.map((transaction) => {
            const isEarn = transaction.type === "EARN";
            return (
              <div
                key={transaction._id || transaction.id}
                className="flex justify-between items-center border-b border-gray-100 pb-3 last:border-0"
              >
                <div className="flex items-start">
                  {isEarn ? (
                    <ArrowUpRight className="mt-1 mr-2 h-4 w-4 text-wellness-green flex-shrink-0" />
                  ) : (
                    <ArrowDownRight className="mt-1 mr-2 h-4 w-4 text-red-500 flex-shrink-0" />
                  )}
                  <div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <p className="font-medium text-gray-900">{transaction.description}</p>
                      <Badge variant="secondary" className="text-xs font-normal">
                        {getSourceLabel(transaction.source)}
                      </Badge>
                    </div>
                    <div className="flex items-center text-xs text-gray-400 mt-1">
                      <Clock className="h-3 w-3 mr-1" />
                      {new Date(transaction.createdAt).toLocaleString()}
                    </div>
                  </div>
                </div>
                <div className={`font-bold whitespace-nowrap ml-3 ${isEarn ? "text-wellness-green" : "text-red-500"}`}>
                  {isEarn ? "+" : "-"}
                  {transaction.amount} MC
                </div>
              </div>
            );
          })}
        </div>
      </CardContent>
    </Card>
  );
}
