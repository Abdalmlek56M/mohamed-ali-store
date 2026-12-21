using HardwareStore.Modules.Retail;
using Xunit;

namespace HardwareStore.Api.Tests;

/// <summary>Pure business report rules (no database): date attribution, restocked vs scrap returns, manual returns.</summary>
public sealed class BusinessReportRulesTests
{
    private static StoreOrder Order(DateTimeOffset createdAt, DateTimeOffset updatedAt, decimal total, decimal cost, decimal netProfit,
        params (string EventType, DateTimeOffset At)[] events) => new()
    {
        Id = Guid.NewGuid(),
        Reference = "ORD-1",
        TrackingToken = "TOK-1",
        CustomerName = "Customer",
        PhoneNumber = "01012345678",
        Status = OrderStatus.Completed,
        PaymentStatus = PaymentStatus.Paid,
        CreatedAtUtc = createdAt,
        UpdatedAtUtc = updatedAt,
        Total = total,
        Subtotal = total,
        Items =
        [
            new OrderItem
            {
                Id = Guid.NewGuid(),
                Name = "GPU",
                Quantity = 1,
                UnitPrice = total,
                LineTotal = total,
                UnitCostSnapshot = cost,
                NetProfit = netProfit,
                Components =
                [
                    new OrderItemComponent
                    {
                        Id = Guid.NewGuid(),
                        UnitId = Guid.NewGuid(),
                        AllocationPercent = 100m,
                        RevenueAmount = total,
                        CostAmount = cost,
                        NetProfit = netProfit
                    }
                ]
            }
        ],
        Events = events.Select(e => new OrderEvent
        {
            Id = Guid.NewGuid(),
            EventType = e.EventType,
            CreatedAtUtc = e.At
        }).ToList()
    };

    [Fact]
    public void OrderBusinessTimeUtc_prefers_completion_then_delivery_then_created_and_never_updated()
    {
        var created = DateTimeOffset.Parse("2026-10-01T10:00:00Z");
        var delivered = DateTimeOffset.Parse("2026-10-02T12:00:00Z");
        var completed = DateTimeOffset.Parse("2026-10-03T14:00:00Z");
        var mutatedUpdated = DateTimeOffset.Parse("2026-12-15T09:00:00Z");

        var withBoth = Order(created, mutatedUpdated, 300m, 100m, 200m,
            (BusinessReportRules.DeliveredEventType, delivered),
            (BusinessReportRules.CompletedEventType, completed));
        Assert.Equal(completed, BusinessReportRules.OrderBusinessTimeUtc(withBoth));

        var withDeliveredOnly = Order(created, mutatedUpdated, 300m, 100m, 200m,
            (BusinessReportRules.DeliveredEventType, delivered));
        Assert.Equal(delivered, BusinessReportRules.OrderBusinessTimeUtc(withDeliveredOnly));

        var withoutEvents = Order(created, mutatedUpdated, 300m, 100m, 200m);
        Assert.Equal(created, BusinessReportRules.OrderBusinessTimeUtc(withoutEvents));
    }

    [Fact]
    public void Restocked_return_credits_back_cost_so_full_refund_nets_to_zero()
    {
        var order = Order(DateTimeOffset.Parse("2026-10-01T10:00:00Z"), DateTimeOffset.Parse("2026-10-05T10:00:00Z"), 300m, 100m, 200m);
        var restocked = new OrderReturn
        {
            Id = Guid.NewGuid(),
            OrderId = order.Id,
            OrderItemId = order.Items.Single().Id,
            UnitId = order.Items.Single().Components.Single().UnitId,
            RefundAmount = 300m,
            Reason = "Changed mind",
            Status = ReturnStatus.Inspected,
            InspectionCondition = "Open Box",
            InspectedAtUtc = DateTimeOffset.Parse("2026-10-05T10:00:00Z")
        };

        var impact = BusinessReportRules.ComputeReturnImpact(restocked, 100m);
        Assert.Equal(new BusinessReportRules.InspectedReturnImpact(300m, 100m), impact);

        var view = BusinessReportRules.Summarize(new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 31),
            [order], [impact], [], [], [], []);
        Assert.Equal(300m, view.GrossSales);
        Assert.Equal(300m, view.Refunds);
        Assert.Equal(0m, view.CostOfGoods);
        Assert.Equal(0m, view.NetItemProfit);
        Assert.Equal(0m, view.StoreNetResult);
        Assert.Equal(1, view.Returns);
    }

    [Fact]
    public void Scrap_return_loses_unit_cost_without_double_counting()
    {
        var order = Order(DateTimeOffset.Parse("2026-10-01T10:00:00Z"), DateTimeOffset.Parse("2026-10-05T10:00:00Z"), 300m, 100m, 200m);
        var scrapped = new OrderReturn
        {
            Id = Guid.NewGuid(),
            OrderId = order.Id,
            OrderItemId = order.Items.Single().Id,
            UnitId = order.Items.Single().Components.Single().UnitId,
            RefundAmount = 300m,
            Reason = "Burnt",
            Status = ReturnStatus.Inspected,
            InspectionCondition = "Scrap",
            InspectedAtUtc = DateTimeOffset.Parse("2026-10-05T10:00:00Z")
        };

        var impact = BusinessReportRules.ComputeReturnImpact(scrapped, 100m);
        Assert.Equal(new BusinessReportRules.InspectedReturnImpact(300m, 0m), impact);

        var view = BusinessReportRules.Summarize(new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 31),
            [order], [impact], [], [], [], []);
        Assert.Equal(300m, view.Refunds);
        Assert.Equal(100m, view.CostOfGoods);
        Assert.Equal(-100m, view.NetItemProfit);
        Assert.Equal(-100m, view.StoreNetResult);
    }

    [Fact]
    public void Standalone_manual_return_is_included_in_refunds_and_returns_count()
    {
        var manual = new OrderReturn
        {
            Id = Guid.NewGuid(),
            OrderId = null,
            OrderItemId = null,
            UnitId = null,
            IsManual = true,
            RefundAmount = 150m,
            Reason = "Manual goodwill refund",
            Status = ReturnStatus.Inspected,
            InspectionCondition = "Used",
            InspectedAtUtc = DateTimeOffset.Parse("2026-10-12T10:00:00Z")
        };

        var impact = BusinessReportRules.ComputeReturnImpact(manual, null);
        Assert.Equal(new BusinessReportRules.InspectedReturnImpact(150m, 0m), impact);

        var view = BusinessReportRules.Summarize(new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 31),
            [], [impact], [], [], [], []);
        Assert.Equal(150m, view.Refunds);
        Assert.Equal(-150m, view.NetItemProfit);
        Assert.Equal(-150m, view.StoreNetResult);
        Assert.Equal(1, view.Returns);
    }

    [Fact]
    public void Reversed_partner_earnings_are_excluded_from_partner_accrued()
    {
        var order = Order(DateTimeOffset.Parse("2026-10-01T10:00:00Z"), DateTimeOffset.Parse("2026-10-05T10:00:00Z"), 300m, 100m, 200m);
        var activeEarning = new PartnerEarning { Id = Guid.NewGuid(), PartnerId = Guid.NewGuid(), Amount = 40m, Status = EarningStatus.Outstanding };
        var reversedEarning = new PartnerEarning { Id = Guid.NewGuid(), PartnerId = Guid.NewGuid(), Amount = 60m, Status = EarningStatus.Reversed };

        var view = BusinessReportRules.Summarize(new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 31),
            [order], [], [], [activeEarning, reversedEarning], [], []);

        Assert.Equal(40m, view.PartnerAccrued);
    }

    [Fact]
    public void Waived_completed_order_records_zero_sales_and_real_cost_loss_without_fake_profit()
    {
        var waivedOrder = Order(DateTimeOffset.Parse("2026-10-01T10:00:00Z"), DateTimeOffset.Parse("2026-10-05T10:00:00Z"), 2000m, 1200m, 800m);
        waivedOrder.PaymentStatus = PaymentStatus.Waived;
        waivedOrder.PaymentRequired = false;

        var view = BusinessReportRules.Summarize(new DateOnly(2026, 10, 1), new DateOnly(2026, 10, 31),
            [waivedOrder], [], [], [], [], []);

        Assert.Equal(0m, view.GrossSales);
        Assert.Equal(0m, view.Discounts);
        Assert.Equal(1200m, view.CostOfGoods);
        Assert.Equal(-1200m, view.NetItemProfit);
        Assert.Equal(-1200m, view.StoreNetResult);
        Assert.Equal(1, view.CompletedOrders);
    }
}
