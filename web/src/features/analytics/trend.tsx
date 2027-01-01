"use client";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  Legend,
} from "recharts";
import type { Overview } from "@/lib/resources";
export default function Trend({ data }: { data: Overview }) {
  return (
    <figure aria-label="Deliveries by UTC creation date">
      <figcaption className="muted mb-2">
        By creation date · Only days with deliveries are shown.
      </figcaption>
      <div style={{ height: 224, width: "100%", minWidth: 0 }}>
        <ResponsiveContainer width="100%" height="100%" minWidth={1}>
          <BarChart
            data={data.series}
            accessibilityLayer
            barCategoryGap="22%"
            barGap={3}
            margin={{ top: 14, right: 10, left: -22 }}
          >
            <CartesianGrid
              vertical={false}
              stroke="var(--line)"
              strokeDasharray="3 4"
            />
            <XAxis
              dataKey="date"
              tickFormatter={(value) => String(value).slice(5)}
              tick={{ fill: "var(--muted)", fontSize: 12 }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fill: "var(--muted)", fontSize: 12 }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              isAnimationActive={false}
              cursor={{ fill: "var(--wash)" }}
              contentStyle={{
                background: "var(--paper)",
                borderColor: "var(--line)",
                borderRadius: 8,
              }}
              itemStyle={{ color: "var(--text)" }}
            />
            <Legend
              iconType="circle"
              iconSize={9}
              formatter={(label) => (
                <span style={{ color: "var(--text)" }}>{label}</span>
              )}
            />
            {(["deliveries", "successful", "failed"] as const).map((key, i) => (
              <Bar
                key={key}
                dataKey={key}
                name={["Total", "Successful", "Failed"][i]}
                fill={["var(--accent)", "var(--ok)", "var(--bad)"][i]}
                radius={[4, 4, 0, 0]}
                maxBarSize={24}
                isAnimationActive={false}
              />
            ))}
          </BarChart>
        </ResponsiveContainer>
      </div>
      <details className="muted text-xs overflow-auto">
        <summary>View trend data by date</summary>
        <table aria-label="Deliveries by UTC creation date">
          <thead>
            <tr>
              <th scope="col">UTC</th>
              <th scope="col">Total</th>
              <th scope="col">Success</th>
              <th scope="col">Failed</th>
            </tr>
          </thead>
          <tbody>
            {data.series.map((b) => (
              <tr key={b.date}>
                <td>{b.date}</td>
                <td>{b.deliveries}</td>
                <td>{b.successful}</td>
                <td>{b.failed}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
