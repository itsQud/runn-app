package tech.holymoly.runn.location;

import org.junit.Test;
import static org.junit.Assert.*;

public final class GpsFilterTest {
    private static GpsFilter.Point p(double lat,double lon,long t,double accuracy,Float vertical) {
        return new GpsFilter.Point(lat,lon,t,accuracy,100d,vertical,false);
    }

    @Test public void datelineUsesShortArc(){
        assertEquals(22.2,GpsFilter.distance(p(0,179.9999,1000,4,4f),p(0,-179.9999,8000,4,4f)),1.0);
    }
    @Test public void rejectsDuplicateWeakAndUnrealisticFixes(){
        GpsFilter.Point a=p(54,25,1000,4,4f);
        assertNull(GpsFilter.accept(a,p(54,25,1000,4,4f),false,false));
        assertNull(GpsFilter.accept(a,p(54,25,2000,80,4f),false,false));
        assertNull(GpsFilter.accept(a,p(55,25,2000,4,4f),false,false));
        assertNull(GpsFilter.accept(a,p(54.000001,25,2000,4,4f),false,false));
        assertNotNull(GpsFilter.accept(a,p(54.00008,25,3000,4,4f),false,false));
    }
    @Test public void pausesAndSignalGapsStartSeparateSegments(){
        GpsFilter.Point a=p(54,25,1000,4,4f);
        assertTrue(GpsFilter.accept(a,p(54.01,25,9000,4,4f),true,false).isBreak());
        assertTrue(GpsFilter.accept(a,p(54.01,25,32000,4,4f),false,false).isBreak());
        assertFalse(GpsFilter.accept(a,p(54.00004,25,3000,4,4f),false,true).isBreak());
    }
    @Test public void ignoresHeightWhenVerticalUncertaintyIsMissing(){
        assertNull(GpsFilter.accept(null,p(54,25,1000,4,null),false,false).altitude());
        assertNull(GpsFilter.accept(null,p(54,25,1000,4,40f),false,false).altitude());
        assertEquals(100d,GpsFilter.accept(null,p(54,25,1000,4,4f),false,false).altitude(),0d);
    }
}
